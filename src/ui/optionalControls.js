// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Contrast and RGB sliders are optional: many monitors lack
 * them, and reading them costs I2C time. This module chooses the features a
 * scan reads, stores the support each scan finds in the status keys that the
 * preferences display, and switches a control the user just enabled back off
 * when no monitor supports it.
 */

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {summarizeErrorText} from '../services/errorUtils.js';
import {OPTIONAL_CONTROL_STATUS, SETTINGS_KEYS} from '../shared/settings.js';
import {
    COLOR_FEATURES,
    DISPLAY_FEATURES,
    DISPLAY_QUERY_STATUS,
    hasReadableFeatureRange,
} from '../services/display/display.js';

function createControls() {
    return [
        {
            settingKey: SETTINGS_KEYS.SHOW_CONTRAST_SLIDER,
            statusKey: SETTINGS_KEYS.CONTRAST_CONTROL_STATUS,
            featureIds: [DISPLAY_FEATURES.CONTRAST],
            unavailableTitle: _('Contrast controls unavailable'),
            unavailableMessage: _(
                'The extension could not find compatible contrast controls on any detected monitor',
            ),
            checkFailedTitle: _('Could not check contrast controls'),
            noDisplaysMessage: _(
                'No compatible external display was available to check contrast controls',
            ),
        },
        {
            settingKey: SETTINGS_KEYS.SHOW_COLOR_SLIDERS,
            statusKey: SETTINGS_KEYS.COLOR_CONTROL_STATUS,
            featureIds: COLOR_FEATURES,
            unavailableTitle: _('RGB controls unavailable'),
            unavailableMessage: _(
                'The extension could not find compatible red, green, or blue controls on any detected monitor',
            ),
            checkFailedTitle: _('Could not check RGB controls'),
            noDisplaysMessage: _(
                'No compatible external display was available to check RGB controls',
            ),
        },
    ];
}

/**
 * Decide whether external monitors support any of `featureIds`.
 *
 * @param {import('../services/display/display.js').DisplayQueryResult} result - A completed scan.
 * @param {string[]} featureIds - Features of one optional control.
 * @returns {string} An OPTIONAL_CONTROL_STATUS value.
 */
function classifySupport(result, featureIds) {
    const supported = result.displays.some(display =>
        featureIds.some(id => hasReadableFeatureRange(display.features[id])),
    );
    if (supported) {
        return OPTIONAL_CONTROL_STATUS.AVAILABLE;
    }
    if (result.detectStatus !== DISPLAY_QUERY_STATUS.OK) {
        return OPTIONAL_CONTROL_STATUS.CHECK_FAILED;
    }
    if (result.displays.length === 0) {
        return OPTIONAL_CONTROL_STATUS.NO_DISPLAYS;
    }
    // A feature with no answer (for example after a timeout) proves nothing.
    const answered = result.displays.every(display =>
        featureIds.every(id => Object.hasOwn(display.features, id)),
    );
    return answered ? OPTIONAL_CONTROL_STATUS.UNAVAILABLE : OPTIONAL_CONTROL_STATUS.CHECK_FAILED;
}

export class OptionalControls {
    #settings;
    #logger;
    #onRefresh;
    #onRender;
    #controls = createControls();
    /** Setting keys the user enabled that no scan has reported on yet. */
    #newlyEnabled = new Set();
    #applyingScan = false;

    /**
     * @param {object} params - Dependencies.
     * @param {Gio.Settings} params.settings - Extension settings.
     * @param {import('../services/log.js').Logger} params.logger - Troubleshooting log.
     * @param {() => void} params.onRefresh - Starts a new scan.
     * @param {() => void} params.onRender - Rebuilds the menu from the last scan.
     */
    constructor({settings, logger, onRefresh, onRender}) {
        this.#settings = settings;
        this.#logger = logger;
        this.#onRefresh = onRefresh;
        this.#onRender = onRender;
        for (const control of this.#controls) {
            settings.connectObject(
                `changed::${control.settingKey}`,
                () => this.#onSettingChanged(control),
                this,
            );
        }
    }

    destroy() {
        this.#settings.disconnectObject(this);
    }

    /** Features that scans read and display rows show: brightness and the enabled optional controls. */
    getRequestedFeatures() {
        const featureIds = [DISPLAY_FEATURES.BRIGHTNESS];
        for (const control of this.#controls) {
            if (this.#settings.get_boolean(control.settingKey)) {
                featureIds.push(...control.featureIds);
            }
        }
        return featureIds;
    }

    /**
     * Record the support found by a completed scan. After the first scan
     * following a user enabling a control, notify them if it is not
     * available, and switch it back off if no monitor supports it.
     *
     * @param {import('../services/display/display.js').DisplayQueryResult} result - The scan.
     */
    applyScan(result) {
        this.#applyingScan = true;
        for (const control of this.#controls) {
            // Enabling a control restarts the scan, so this scan read it.
            if (!this.#settings.get_boolean(control.settingKey)) {
                continue;
            }

            const status = classifySupport(result, control.featureIds);
            if (this.#settings.get_string(control.statusKey) !== status) {
                this.#settings.set_string(control.statusKey, status);
            }
            if (
                !this.#newlyEnabled.delete(control.settingKey) ||
                status === OPTIONAL_CONTROL_STATUS.AVAILABLE
            ) {
                continue;
            }

            // The log stays English for bug reports; the notification is
            // translated.
            const errorSummary = summarizeErrorText(result.detectErrorText);
            this.#logger.warn(
                `newly enabled ${control.settingKey}: ${status}` +
                    (errorSummary ? ` (${errorSummary})` : ''),
            );
            if (status === OPTIONAL_CONTROL_STATUS.UNAVAILABLE) {
                Main.notifyError(control.unavailableTitle, control.unavailableMessage);
                this.#settings.set_boolean(control.settingKey, false);
            } else if (status === OPTIONAL_CONTROL_STATUS.NO_DISPLAYS) {
                Main.notifyError(control.checkFailedTitle, control.noDisplaysMessage);
            } else {
                Main.notifyError(
                    control.checkFailedTitle,
                    errorSummary || _('Monitor controls could not be checked'),
                );
            }
        }
        this.#applyingScan = false;
    }

    #onSettingChanged(control) {
        if (this.#settings.get_boolean(control.settingKey)) {
            this.#newlyEnabled.add(control.settingKey);
            this.#settings.set_string(control.statusKey, OPTIONAL_CONTROL_STATUS.UNKNOWN);
            this.#onRefresh();
            return;
        }

        this.#newlyEnabled.delete(control.settingKey);
        // applyScan() switching a control off is followed by a render anyway.
        if (!this.#applyingScan) {
            this.#onRender();
        }
    }
}
