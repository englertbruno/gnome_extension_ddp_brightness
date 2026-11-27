// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Brightness rows in Quick Settings, below Shell's own sliders:
 * an all-displays row, or a row for each external monitor. A second view of
 * the menu controller's display cache; input reaches the controller through
 * handler callbacks.
 */

import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {SETTINGS_KEYS} from '../../shared/settings.js';
import {DISPLAY_FEATURES, DISPLAY_KIND, getMonitorKey} from '../../services/display/display.js';
import {getDisplayLabels} from '../displayLabel.js';
import {selectDisplayView} from '../displayView.js';
import DisplayBrightnessItem from './displayBrightnessItem.js';

/** Rows span both columns of the Quick Settings grid. */
const ROW_COLUMN_SPAN = 2;

function getBrightnessRatio(display) {
    const {current, max} = display.features[DISPLAY_FEATURES.BRIGHTNESS];
    return current / max;
}

/**
 * Choose the rows for the cached displays: the all-displays row in the linked
 * view, otherwise a row for each external monitor. Shell's own slider covers
 * the built-in display.
 *
 * @param {import('../../services/display/display.js').DisplayInfo[]} displays - Cached displays.
 * @param {import('../../services/display/display.js').DisplayInfo[]} scannedDisplays - The last scan's external displays, among which names are unique.
 * @param {boolean} linkDisplays - The link-displays setting.
 * @returns {{showAllRow: boolean, displayRows: {display: object, key: string, label: string, accessibleLabel: string}[], showLinkToggle: boolean}}
 *     The rows, in display order.
 */
function selectRows(displays, scannedDisplays, linkDisplays) {
    const {brightnessDisplays, canLink, linked} = selectDisplayView(displays, linkDisplays);
    if (linked) {
        return {showAllRow: true, displayRows: [], showLinkToggle: true};
    }
    return {
        showAllRow: false,
        displayRows: brightnessDisplays
            .filter(display => display.kind === DISPLAY_KIND.EXTERNAL)
            .map(display => ({
                display,
                key: getMonitorKey(display),
                ...getDisplayLabels(display, scannedDisplays),
            })),
        showLinkToggle: canLink,
    };
}

/**
 * Find the item that the rows go before: the first item after the first run
 * of sliders from the top of the grid, which are Shell's volume and
 * brightness sliders. Sliders that other extensions add lower down, among the
 * toggles, do not move the rows.
 *
 * @param {object} menu - The Quick Settings menu.
 * @returns {Clutter.Actor|null} The item after Shell's sliders, or null when there is none.
 */
function findItemAfterShellSliders(menu) {
    let item = menu.getFirstItem();
    while (item && !(item instanceof QuickSettings.QuickSlider)) {
        item = item.get_next_sibling();
    }
    while (item instanceof QuickSettings.QuickSlider) {
        item = item.get_next_sibling();
    }
    return item;
}

export default class QuickSettingsSliders {
    #settings;
    #coordinator;
    #onLinkDisplaysToggled;
    #onAllBrightnessRatioChanged;
    #onFeatureValueChanged;
    #quickSettingsMenu;
    /** All-displays row of the linked view, or null. */
    #allRow = null;
    /** Named rows in display order, each with the monitor key and label it was built for. */
    #displayRows = [];
    /** Set when changed rows wait for Quick Settings to close. */
    #rebuildPending = false;
    #rebuildIdleId = 0;

    /**
     * @param {object} params - Dependencies.
     * @param {Gio.Settings} params.settings - Extension settings.
     * @param {import('../../services/display/displayFeatureCoordinator.js').DisplayFeatureCoordinator} params.coordinator - Display cache that the rows show.
     * @param {(linked: boolean) => void} params.onLinkDisplaysToggled - Link toggle, as for the menu's link toggle.
     * @param {(ratio: number) => void} params.onAllBrightnessRatioChanged - Bulk write, as for the menu's all-displays slider.
     * @param {Function} params.onFeatureValueChanged - Feature write, as for a menu slider.
     */
    constructor({
        settings,
        coordinator,
        onLinkDisplaysToggled,
        onAllBrightnessRatioChanged,
        onFeatureValueChanged,
    }) {
        this.#settings = settings;
        this.#coordinator = coordinator;
        this.#onLinkDisplaysToggled = onLinkDisplaysToggled;
        this.#onAllBrightnessRatioChanged = onAllBrightnessRatioChanged;
        this.#onFeatureValueChanged = onFeatureValueChanged;
        this.#quickSettingsMenu = Main.panel.statusArea.quickSettings.menu;
        this.#quickSettingsMenu.connectObject(
            'menu-closed',
            () => this.#onQuickSettingsClosed(),
            this,
        );
    }

    destroy() {
        if (this.#rebuildIdleId) {
            GLib.Source.remove(this.#rebuildIdleId);
            this.#rebuildIdleId = 0;
        }
        this.#quickSettingsMenu.disconnectObject(this);
        this.#quickSettingsMenu = null;
        this.destroyRows();
    }

    /**
     * Show the cached displays. Rows that stay the same only update their
     * values; other changes wait until Quick Settings is closed, so that rows
     * do not move under the pointer. While a scan runs, the rows stay.
     */
    render() {
        const rows = this.#rowsToShow();
        if (rows === null) {
            return;
        }

        const {showAllRow, displayRows, showLinkToggle} = rows;
        // The setting, not the last click, decides the toggle's state.
        if (this.#linkToggle) {
            this.#linkToggle.checked = showAllRow;
        }
        const unchanged =
            showAllRow === (this.#allRow !== null) &&
            showLinkToggle === (this.#linkToggle !== null) &&
            displayRows.length === this.#displayRows.length &&
            displayRows.every(
                ({key, label}, index) =>
                    key === this.#displayRows[index].key &&
                    label === this.#displayRows[index].label,
            );
        if (unchanged) {
            if (this.#allRow) {
                this.#allRow.syncFromValue(this.#coordinator.getBrightnessRatio());
            }
            for (const [index, {display}] of displayRows.entries()) {
                this.#displayRows[index].item.syncFromValue(getBrightnessRatio(display));
            }
            return;
        }
        if (this.#quickSettingsMenu.isOpen) {
            this.#rebuildPending = true;
            return;
        }

        this.#replaceRows(rows);
    }

    /**
     * Apply coordinator results to the rows without triggering writes.
     *
     * @param {import('../../services/display/displayFeatureCoordinator.js').DisplayUpdate} result - Prepared update.
     */
    syncFeatures(result) {
        for (const {display, featureId, ratio} of result.updates) {
            if (
                featureId !== DISPLAY_FEATURES.BRIGHTNESS ||
                display.kind !== DISPLAY_KIND.EXTERNAL
            ) {
                continue;
            }
            const key = getMonitorKey(display);
            const row = this.#displayRows.find(row => row.key === key);
            if (row) {
                row.item.syncFromValue(ratio);
            }
        }
        if (this.#allRow) {
            this.#allRow.syncFromValue(result.ratio);
        }
    }

    /** The rows in their order in Quick Settings: the all-displays row, or the named rows. */
    get #items() {
        return this.#allRow ? [this.#allRow] : this.#displayRows.map(({item}) => item);
    }

    /** The link toggle, which the first row holds, or null without one. */
    get #linkToggle() {
        return this.#items[0]?.linkToggle ?? null;
    }

    /** @returns {object|null} The rows for the cached displays, from selectRows(), or null while a scan runs. */
    #rowsToShow() {
        const displays = this.#coordinator.displays;
        if (displays === null) {
            return null;
        }
        return selectRows(
            displays,
            this.#coordinator.scannedDisplays,
            this.#settings.get_boolean(SETTINGS_KEYS.LINK_DISPLAYS),
        );
    }

    /**
     * Destroy the current rows and insert the new ones below Shell's sliders.
     *
     * @param {object} rows - Rows from selectRows().
     */
    #replaceRows({showAllRow, displayRows, showLinkToggle}) {
        this.destroyRows();
        this.#rebuildPending = false;
        const link = showLinkToggle
            ? {
                  linked: showAllRow,
                  onToggled: linked => this.#onLinkToggled(linked),
              }
            : null;
        if (showAllRow) {
            this.#allRow = new DisplayBrightnessItem({
                label: _('All displays'),
                accessibleName: _('Brightness for all displays'),
                value: this.#coordinator.getBrightnessRatio(),
                onValueChanged: this.#onAllBrightnessRatioChanged,
                link,
            });
        }
        this.#displayRows = displayRows.map(({display, key, label, accessibleLabel}, index) => ({
            key,
            label,
            item: new DisplayBrightnessItem({
                label,
                accessibleName: _('Brightness for %s').format(accessibleLabel),
                value: getBrightnessRatio(display),
                onValueChanged: ratio => this.#onRowInput(key, ratio),
                link: index === 0 ? link : null,
            }),
        }));

        const sibling = findItemAfterShellSliders(this.#quickSettingsMenu);
        for (const item of this.#items) {
            if (sibling) {
                this.#quickSettingsMenu.insertItemBefore(item, sibling, ROW_COLUMN_SPAN);
            } else {
                this.#quickSettingsMenu.addItem(item, ROW_COLUMN_SPAN);
            }
        }
    }

    /** Write a row's brightness to the display that now has its key. */
    #onRowInput(key, ratio) {
        const display = this.#coordinator.displays?.find(
            display => display.kind === DISPLAY_KIND.EXTERNAL && getMonitorKey(display) === key,
        );
        if (!display) {
            return;
        }
        this.#onFeatureValueChanged({
            displayId: display.id,
            featureId: DISPLAY_FEATURES.BRIGHTNESS,
            value: Math.round(ratio * display.features[DISPLAY_FEATURES.BRIGHTNESS].max),
        });
    }

    /**
     * Show the other view for the link toggle although Quick Settings is
     * open. The rebuild destroys the toggle with its row, so it runs on the
     * idle turn after the click, not inside it.
     */
    #onLinkToggled(linked) {
        this.#onLinkDisplaysToggled(linked);
        this.#queueRebuild(() => {
            const rows = this.#rowsToShow();
            if (rows === null) {
                return;
            }
            // Keyboard focus on the toggle or a slider would go with the rows.
            const focus = global.stage.key_focus;
            const refocus = focus !== null && this.#items.some(item => item.contains(focus));
            this.#replaceRows(rows);
            if (refocus) {
                const focusRoot = this.#items[0] ?? this.#quickSettingsMenu.actor;
                focusRoot.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
            }
        });
    }

    #onQuickSettingsClosed() {
        if (!this.#rebuildPending) {
            return;
        }
        this.#queueRebuild(() => {
            // Quick Settings may have been reopened before this idle turn.
            if (!this.#quickSettingsMenu.isOpen) {
                this.render();
            }
        });
    }

    /** Run `rebuild` on the next idle turn, in place of a rebuild queued before. */
    #queueRebuild(rebuild) {
        if (this.#rebuildIdleId) {
            GLib.Source.remove(this.#rebuildIdleId);
        }
        this.#rebuildIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.#rebuildIdleId = 0;
            rebuild();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Remove the rows until the next render; after a monitor change their displays are unknown. */
    destroyRows() {
        for (const item of this.#items) {
            item.destroy();
        }
        this.#allRow = null;
        this.#displayRows = [];
    }
}
