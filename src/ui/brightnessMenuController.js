// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Drives one brightness menu, in the top bar or in Quick
 * Settings, and in Quick Settings also the brightness rows below Shell's
 * sliders: schedules display scans, turns input into writes, and keeps the
 * rows in sync with changes made elsewhere.
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {summarizeErrorText} from '../services/errorUtils.js';
import {approximatelyEqual} from '../shared/numberUtils.js';
import {SETTINGS_KEYS} from '../shared/settings.js';
import {
    DISPLAY_FEATURES,
    DISPLAY_QUERY_STATUS,
    getMonitorKey,
} from '../services/display/display.js';
import {DisplayFeatureCoordinator} from '../services/display/displayFeatureCoordinator.js';
import {BrightnessOsd} from './brightnessOsd.js';
import {TroubleshootingDialogManager} from './dialog/troubleshootingDialogManager.js';
import BrightnessMenuView from './menu/brightnessMenuView.js';
import {getDisplayLabels} from './displayLabel.js';
import {MENU_ACTIONS, MenuActionScheduler} from './menu/menuActionScheduler.js';
import {OptionalControls} from './optionalControls.js';
import QuickSettingsSliders from './quickSettings/quickSettingsSliders.js';

/** Login and monitor hotplug report several changes in a row; scan once they settle. */
const TOPOLOGY_REFRESH_DELAY_MS = 800;

/** Settings that change how cached displays are shown. */
const RENDER_KEYS = [
    SETTINGS_KEYS.LINK_DISPLAYS,
    SETTINGS_KEYS.SHOW_VALUE_LABEL,
    SETTINGS_KEYS.SHOW_LOG_BUTTON,
];

/** Settings that change which displays or features a scan finds. */
const RESCAN_KEYS = [
    SETTINGS_KEYS.SHOW_INTERNAL_SLIDER,
    SETTINGS_KEYS.BRIGHTNESS_CONTROL_METHOD,
    SETTINGS_KEYS.DISABLE_DISPLAY_STATE_CHECK,
    SETTINGS_KEYS.DDCUTIL_BINARY_PATH,
    SETTINGS_KEYS.DDCUTIL_ADDITIONAL_ARGS,
];

export default class BrightnessMenuController {
    #host;
    #settings;
    #ddcClient;
    #logger;
    #extension;
    #coordinator;
    #menuView;
    #menuActions;
    #osd;
    #optionalControls;
    #dialogs;
    /** Handlers for input from the menu and the Quick Settings rows. */
    #inputHandlers;
    /** Present when the host is the Quick Settings tile. */
    #quickSettingsSliders = null;
    #detection = {
        detectStatus: DISPLAY_QUERY_STATUS.OK,
        detectErrorText: null,
    };

    #loadCancellable = null;
    #topologyRefreshId = 0;

    /**
     * @param {object} params - Dependencies.
     * @param {Clutter.Actor} params.host - Indicator that owns the menu; scrolling over it changes brightness.
     * @param {object} params.menu - The host's PopupMenu.
     * @param {boolean} [params.inQuickSettings=false] - The host is the Quick Settings tile, so add brightness rows to Quick Settings.
     * @param {Gio.Settings} params.settings - Extension settings.
     * @param {import('../services/ddc/ddcClient.js').DdcClient} params.ddcClient - External displays.
     * @param {import('../services/log.js').Logger} params.logger - Troubleshooting log.
     * @param {import('resource:///org/gnome/shell/extensions/extension.js').Extension} params.extension - This extension.
     */
    constructor({host, menu, inQuickSettings = false, settings, ddcClient, logger, extension}) {
        this.#host = host;
        this.#settings = settings;
        this.#ddcClient = ddcClient;
        this.#logger = logger;
        this.#extension = extension;
        this.#coordinator = new DisplayFeatureCoordinator({
            settings,
            ddcClient,
            brightnessManager: Main.brightnessManager,
        });
        this.#menuActions = new MenuActionScheduler({
            menu,
            onRenderCache: () => this.#renderMenu(),
            onRescan: () => {
                this.#loadDisplays();
            },
        });
        this.#osd = new BrightnessOsd({settings, coordinator: this.#coordinator});
        this.#optionalControls = new OptionalControls({
            settings,
            logger,
            onRefresh: () => this.requestRefresh(),
            onRender: () => this.#requestRender(),
        });
        this.#dialogs = new TroubleshootingDialogManager({logger});
        this.#inputHandlers = {
            onLinkDisplaysToggled: linked => {
                // The setting change only asks for a rebuild once the menu is
                // closed; the toggle shows the other view at once.
                this.#settings.set_boolean(SETTINGS_KEYS.LINK_DISPLAYS, linked);
                this.#menuActions.renderNow();
            },
            onAllBrightnessRatioChanged: ratio => {
                this.#applyDisplayUpdate(this.#coordinator.setAllBrightness(ratio), {
                    showBulkOsd: true,
                });
            },
            onFeatureValueChanged: ({displayId, featureId, value}) => {
                this.#applyDisplayUpdate(
                    this.#coordinator.setFeatureValue(displayId, featureId, value),
                    {scheduleDisplayOsd: true},
                );
            },
            onOpenPreferences: () => this.#extension.openPreferences(),
            onReloadDisplays: () => this.requestRefresh(),
            onOpenLog: () => {
                this.#menuActions.runAfterActivation(() => this.#dialogs.openLog());
            },
            onOpenInstallInstructions: () => {
                this.#menuActions.runAfterActivation(() => {
                    this.#dialogs.openInstallInstructions();
                });
            },
        };
        this.#menuView = new BrightnessMenuView({
            menu,
            showBrightness: !inQuickSettings,
            handlers: this.#inputHandlers,
        });

        for (const key of RENDER_KEYS) {
            settings.connectObject(`changed::${key}`, () => this.#requestRender(), this);
        }
        for (const key of RESCAN_KEYS) {
            settings.connectObject(`changed::${key}`, () => this.requestRefresh(), this);
        }
        settings.connectObject(
            `changed::${SETTINGS_KEYS.HIDDEN_MONITORS}`,
            () => this.#onHiddenMonitorsChanged(),
            this,
        );
        ddcClient.connectObject(
            'write-failed',
            (_client, details) => this.#onWriteFailed(details),
            this,
        );
        Main.brightnessManager.connectObject(
            'user-update',
            () => this.#onInternalBrightnessChanged(),
            this,
        );
        Main.layoutManager.connectObject('monitors-changed', () => this.#onMonitorsChanged(), this);
        host.connectObject('scroll-event', (_actor, event) => this.#handleScroll(event), this);

        if (inQuickSettings) {
            this.#quickSettingsSliders = new QuickSettingsSliders({
                settings,
                coordinator: this.#coordinator,
                onLinkDisplaysToggled: this.#inputHandlers.onLinkDisplaysToggled,
                onAllBrightnessRatioChanged: this.#inputHandlers.onAllBrightnessRatioChanged,
                onFeatureValueChanged: this.#inputHandlers.onFeatureValueChanged,
            });
        }
        this.#menuView.showLoading();
        this.#queueTopologyRefresh();
    }

    destroy() {
        this.#osd.cancelPending();
        this.#osd = null;
        this.#removeTopologyRefresh();
        if (this.#loadCancellable) {
            this.#loadCancellable.cancel();
            this.#loadCancellable = null;
        }
        this.#menuActions.destroy();

        this.#settings.disconnectObject(this);
        this.#ddcClient.disconnectObject(this);
        Main.brightnessManager.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        this.#host.disconnectObject(this);

        this.#optionalControls.destroy();
        this.#dialogs.destroy();
        if (this.#quickSettingsSliders) {
            this.#quickSettingsSliders.destroy();
            this.#quickSettingsSliders = null;
        }
        this.#menuView.destroy();
    }

    /**
     * Cancel the running scan and start a new one. When sliders are showing,
     * the new scan waits until the menu is closed, so that rows do not move
     * under the pointer.
     */
    requestRefresh() {
        this.#removeTopologyRefresh();
        if (this.#loadCancellable) {
            this.#loadCancellable.cancel();
            this.#loadCancellable = null;
        }

        if (this.#coordinator.displays === null) {
            // Only the loading row is showing, so nothing can be disturbed.
            this.#loadDisplays();
        } else {
            this.#menuActions.request(MENU_ACTIONS.RESCAN);
        }
    }

    /** Change every display's brightness by `deltaRatio`, as keyboard shortcuts do. */
    adjustAllBrightness(deltaRatio) {
        this.#applyDisplayUpdate(this.#coordinator.adjustAllBrightness(deltaRatio), {
            showBulkOsd: true,
        });
    }

    /**
     * Change brightness by the scroll step for each wheel notch, or in
     * proportion to touchpad scrolling.
     *
     * @param {Clutter.Event} event - Scroll event over the host.
     * @returns {boolean} Clutter.EVENT_STOP when brightness changed.
     */
    #handleScroll(event) {
        if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED) {
            return Clutter.EVENT_PROPAGATE;
        }

        let steps;
        switch (event.get_scroll_direction()) {
            case Clutter.ScrollDirection.UP:
                steps = 1;
                break;
            case Clutter.ScrollDirection.DOWN:
                steps = -1;
                break;
            case Clutter.ScrollDirection.SMOOTH: {
                const [, dy] = event.get_scroll_delta();
                const inverted = event.get_scroll_flags() & Clutter.ScrollFlags.INVERTED;
                steps = inverted ? dy : -dy;
                break;
            }
            default:
                return Clutter.EVENT_PROPAGATE;
        }
        if (approximatelyEqual(steps, 0)) {
            return Clutter.EVENT_PROPAGATE;
        }

        const stepRatio = this.#settings.get_int(SETTINGS_KEYS.SCROLL_STEP_PERCENT) / 100;
        const result = this.#coordinator.adjustAllBrightness(steps * stepRatio);
        if (result.updates.length === 0) {
            return Clutter.EVENT_PROPAGATE;
        }
        this.#applyDisplayUpdate(result, {showBulkOsd: true});
        return Clutter.EVENT_STOP;
    }

    /**
     * Stop the scan and the writes that use the old I2C buses, which can now
     * belong to other monitors, show the displays as loading, and scan again
     * once the changes settle.
     */
    #onMonitorsChanged() {
        if (this.#loadCancellable) {
            this.#loadCancellable.cancel();
            this.#loadCancellable = null;
        }
        this.#ddcClient.forgetDisplays();
        this.#osd.cancelPending();
        this.#coordinator.replaceExternalDisplays(null);
        this.#menuView.showLoading();
        if (this.#quickSettingsSliders) {
            this.#quickSettingsSliders.destroyRows();
        }
        this.#queueTopologyRefresh();
    }

    #queueTopologyRefresh() {
        if (this.#topologyRefreshId) {
            GLib.Source.remove(this.#topologyRefreshId);
        }
        this.#topologyRefreshId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            TOPOLOGY_REFRESH_DELAY_MS,
            () => {
                this.#topologyRefreshId = 0;
                this.requestRefresh();
                return GLib.SOURCE_REMOVE;
            },
        );
    }

    #removeTopologyRefresh() {
        if (this.#topologyRefreshId) {
            GLib.Source.remove(this.#topologyRefreshId);
            this.#topologyRefreshId = 0;
        }
    }

    async #loadDisplays() {
        this.#osd.cancelPending();
        this.#coordinator.replaceExternalDisplays(null);
        this.#menuView.showLoading();

        const requestedFeatures = this.#optionalControls.getRequestedFeatures();
        const cancellable = new Gio.Cancellable();
        if (this.#loadCancellable) {
            this.#loadCancellable.cancel();
        }
        this.#loadCancellable = cancellable;
        let result;
        try {
            result = await this.#ddcClient.getDisplays(requestedFeatures, cancellable);
        } catch (error) {
            if (cancellable.is_cancelled()) {
                return;
            }
            this.#logger.error(`display scan failed: ${error.message}`);
            result = {
                displays: [],
                detectStatus: DISPLAY_QUERY_STATUS.FAILED,
                detectErrorText: error.message,
            };
        }
        // A newer scan, requestRefresh(), a monitor change and destroy() cancel
        // this scan; until then it is the one stored.
        if (cancellable.is_cancelled()) {
            return;
        }
        this.#loadCancellable = null;

        this.#coordinator.replaceExternalDisplays(result.displays);
        this.#detection = {
            detectStatus: result.detectStatus,
            detectErrorText: result.detectErrorText,
        };
        this.#logger.info(
            `display scan found ${result.displays.length} external display(s), status ${result.detectStatus}`,
        );
        if (result.detectStatus === DISPLAY_QUERY_STATUS.OK) {
            this.#storeDetectedMonitors(result.displays);
        }
        this.#optionalControls.applyScan(result);
        // Only the loading row is showing. It takes no input, so it can be
        // replaced even while the menu is open.
        this.#renderMenu();
        if (this.#quickSettingsSliders) {
            this.#quickSettingsSliders.render();
        }
    }

    /**
     * Store the scanned monitors' keys and labels for the preferences, which
     * list them so that the user can hide them.
     *
     * @param {import('../services/display/display.js').DisplayInfo[]} displays - External displays of a successful scan.
     */
    #storeDetectedMonitors(displays) {
        const detected = new GLib.Variant(
            'a(ss)',
            displays.map(display => [
                getMonitorKey(display),
                getDisplayLabels(display, displays).label,
            ]),
        );
        const key = SETTINGS_KEYS.DETECTED_MONITORS;
        if (!detected.equal(this.#settings.get_value(key))) {
            this.#settings.set_value(key, detected);
        }
    }

    #onHiddenMonitorsChanged() {
        this.#coordinator.applyHiddenMonitors();
        this.#requestRender();
    }

    /**
     * Rebuild the menu and the Quick Settings rows from cached displays, each
     * once it is closed.
     */
    #requestRender() {
        if (this.#coordinator.displays === null) {
            return;
        }
        this.#menuActions.request(MENU_ACTIONS.RENDER_CACHE);
        if (this.#quickSettingsSliders) {
            this.#quickSettingsSliders.render();
        }
    }

    #renderMenu() {
        const displays = this.#coordinator.displays;
        if (displays === null) {
            return;
        }

        this.#osd.cancelPending();
        this.#menuView.render(
            {
                displays,
                scannedDisplays: this.#coordinator.scannedDisplays,
                brightnessRatio: this.#coordinator.getBrightnessRatio(),
                allMonitorsHidden: this.#coordinator.allMonitorsHidden,
                ...this.#detection,
            },
            {
                linkDisplays: this.#settings.get_boolean(SETTINGS_KEYS.LINK_DISPLAYS),
                showValueLabel: this.#settings.get_boolean(SETTINGS_KEYS.SHOW_VALUE_LABEL),
                featureIds: this.#optionalControls.getRequestedFeatures(),
                showLogButton: this.#settings.get_boolean(SETTINGS_KEYS.SHOW_LOG_BUTTON),
            },
        );
    }

    #onWriteFailed(details) {
        Main.notifyError(
            _('Could not change monitor setting'),
            summarizeErrorText(details) || _('The display rejected the command'),
        );
        this.requestRefresh();
    }

    #onInternalBrightnessChanged() {
        const update = this.#coordinator.syncInternalBrightness();
        if (update) {
            this.#applyDisplayUpdate(update);
        }
    }

    /**
     * Show a coordinator result on the menu sliders, the Quick Settings rows
     * and as OSD feedback. A rejected write rescans; the rescan waits for the
     * current input event to finish.
     *
     * @param {import('../services/display/displayFeatureCoordinator.js').DisplayUpdate} result - Changes to show.
     * @param {{scheduleDisplayOsd?: boolean, showBulkOsd?: boolean}} [feedback] - Delayed per-display or immediate bulk feedback.
     */
    #applyDisplayUpdate(result, {scheduleDisplayOsd = false, showBulkOsd = false} = {}) {
        if (result.updates.length === 0) {
            return;
        }
        this.#menuView.syncFeatures(result);
        if (this.#quickSettingsSliders) {
            this.#quickSettingsSliders.syncFeatures(result);
        }
        for (const {display, featureId, ratio} of result.updates) {
            if (featureId !== DISPLAY_FEATURES.BRIGHTNESS) {
                continue;
            }
            if (scheduleDisplayOsd) {
                this.#osd.scheduleDisplay(display, ratio);
            } else {
                this.#osd.cancelDisplay(display.id);
            }
        }
        if (showBulkOsd) {
            this.#osd.showBulk(result.ratio);
        }
        if (result.updates.some(update => update.ok === false)) {
            Main.notifyError(
                _('Could not change monitor setting'),
                _('The display rejected the command'),
            );
            this.requestRefresh();
        }
    }
}
