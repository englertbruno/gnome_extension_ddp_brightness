// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview The cache of scanned displays that the menu and the Quick
 * Settings rows show, and the writes that change it. Monitors the user hid
 * are left out of the cache, so no input path reaches them. Every input path
 * returns a {@link DisplayUpdate}; the views apply it to sliders without
 * writing back.
 */

import {clamp} from '../../shared/numberUtils.js';
import {SETTINGS_KEYS} from '../../shared/settings.js';
import {
    DISPLAY_FEATURES,
    INTERNAL_DISPLAY_ID,
    getMonitorKey,
    hasReadableFeatureRange,
    sanitizeFeatureValue,
} from './display.js';
import {getInternalDisplay, setInternalBrightness} from './internalDisplay.js';

/**
 * @typedef {object} FeatureUpdate
 * @property {import('./display.js').DisplayInfo} display - Affected live cache record; callers must not modify it.
 * @property {string} featureId - A DISPLAY_FEATURES value.
 * @property {number} ratio - Snapshot of the effective value divided by its maximum for this operation.
 * @property {boolean|null} ok - Whether the write was accepted; null for a
 *     change reported by GNOME Shell rather than written by the extension.
 */

/**
 * @typedef {object} DisplayUpdate
 * @property {FeatureUpdate[]} updates - Changed features; empty when nothing changed.
 * @property {number} ratio - Mean brightness ratio of all cached displays.
 */

export class DisplayFeatureCoordinator {
    #settings;
    #ddcClient;
    #brightnessManager;
    /** External displays of the last completed scan, hidden ones included; null while a scan runs. */
    #scannedDisplays = null;
    /** The built-in display as of the last completed scan, or null. */
    #internalDisplay = null;
    #displays = null;

    /**
     * @param {object} params - Dependencies.
     * @param {Gio.Settings} params.settings - Extension settings.
     * @param {import('../ddc/ddcClient.js').DdcClient} params.ddcClient - Writes external displays.
     * @param {object} params.brightnessManager - `Main.brightnessManager`.
     */
    constructor({settings, ddcClient, brightnessManager}) {
        this.#settings = settings;
        this.#ddcClient = ddcClient;
        this.#brightnessManager = brightnessManager;
    }

    /**
     * Displays from the last completed scan that are not hidden, or null while
     * a scan runs.
     *
     * @returns {import('./display.js').DisplayInfo[]|null} Cached displays; callers must not modify them.
     */
    get displays() {
        return this.#displays;
    }

    /**
     * External displays of the last completed scan, hidden ones included, or
     * null while a scan runs. A display's name is unique among them.
     *
     * @returns {import('./display.js').DisplayInfo[]|null} Scanned displays; callers must not modify them.
     */
    get scannedDisplays() {
        return this.#scannedDisplays;
    }

    /** Whether the last completed scan found monitors and all of them are hidden. */
    get allMonitorsHidden() {
        return (
            this.#scannedDisplays.length > 0 &&
            this.#scannedDisplays.every(display => !this.#displays.includes(display))
        );
    }

    /**
     * Replace the scan cache, including the built-in display when requested
     * and available. Inclusion and brightness use the state at scan completion.
     *
     * @param {import('./display.js').DisplayInfo[]|null} externalDisplays - Scanned external displays, or null while loading.
     */
    replaceExternalDisplays(externalDisplays) {
        this.#scannedDisplays = externalDisplays;
        this.#internalDisplay =
            externalDisplays !== null &&
            this.#settings.get_boolean(SETTINGS_KEYS.SHOW_INTERNAL_SLIDER)
                ? getInternalDisplay(this.#brightnessManager)
                : null;
        this.applyHiddenMonitors();
    }

    /**
     * Rebuild the cache from the last completed scan, leaving out external
     * displays whose monitor key is in hidden-monitors. The records stay the
     * same objects, so a monitor shown again keeps its cached values.
     */
    applyHiddenMonitors() {
        if (this.#scannedDisplays === null) {
            this.#displays = null;
            return;
        }

        const hiddenKeys = this.#settings.get_strv(SETTINGS_KEYS.HIDDEN_MONITORS);
        const shown = this.#scannedDisplays.filter(
            display => !hiddenKeys.includes(getMonitorKey(display)),
        );
        this.#displays = this.#internalDisplay ? [this.#internalDisplay, ...shown] : shown;
    }

    /**
     * Copy built-in brightness changed outside the extension into the cache.
     *
     * @returns {DisplayUpdate|null} The change, or null when the built-in
     *     display is not in the cache or has no backlight.
     */
    syncInternalBrightness() {
        const cached = this.#findDisplay(INTERNAL_DISPLAY_ID);
        const brightness = getInternalDisplay(this.#brightnessManager)?.features[
            DISPLAY_FEATURES.BRIGHTNESS
        ];
        if (!cached || !brightness) {
            return null;
        }

        cached.features[DISPLAY_FEATURES.BRIGHTNESS] = brightness;
        return this.#createResult([
            {
                display: cached,
                featureId: DISPLAY_FEATURES.BRIGHTNESS,
                ratio: brightness.current / brightness.max,
                ok: null,
            },
        ]);
    }

    /**
     * Write one feature of one display and update the cache.
     *
     * @param {string} displayId - Display identifier.
     * @param {string} featureId - A DISPLAY_FEATURES value.
     * @param {number} value - Requested integer value in the feature's range.
     * @returns {DisplayUpdate} The write, or no updates when the feature is not in the cache.
     */
    setFeatureValue(displayId, featureId, value) {
        const display = this.#findDisplay(displayId);
        if (!display || !hasReadableFeatureRange(display.features[featureId])) {
            return this.#createResult([]);
        }
        return this.#createResult([this.#writeFeature(display, featureId, value)]);
    }

    /** Set every display to the same brightness ratio. */
    setAllBrightness(ratio) {
        return this.#applyBrightness(() => ratio);
    }

    /** Change every display's brightness ratio by the same amount. */
    adjustAllBrightness(deltaRatio) {
        return this.#applyBrightness(ratio => ratio + deltaRatio);
    }

    /** Mean brightness ratio of the cached displays, or 0 without any. */
    getBrightnessRatio() {
        const ranges = (this.#displays ?? [])
            .map(display => display.features[DISPLAY_FEATURES.BRIGHTNESS])
            .filter(hasReadableFeatureRange);
        if (ranges.length === 0) {
            return 0;
        }
        const sum = ranges.reduce((total, range) => total + range.current / range.max, 0);
        return sum / ranges.length;
    }

    /** @param {(ratio: number) => number} getRatio - New ratio from a display's current one. */
    #applyBrightness(getRatio) {
        // Relative changes start from the built-in panel's actual level, which
        // hardware keys may have changed without a notification to the menu.
        this.syncInternalBrightness();

        const updates = [];
        for (const display of this.#displays ?? []) {
            const range = display.features[DISPLAY_FEATURES.BRIGHTNESS];
            if (!hasReadableFeatureRange(range)) {
                continue;
            }
            const ratio = clamp(getRatio(range.current / range.max), 0, 1);
            updates.push(
                this.#writeFeature(
                    display,
                    DISPLAY_FEATURES.BRIGHTNESS,
                    Math.round(ratio * range.max),
                ),
            );
        }
        return this.#createResult(updates);
    }

    #writeFeature(display, featureId, value) {
        const feature = display.features[featureId];
        const safeValue = sanitizeFeatureValue(
            featureId,
            value,
            feature.max,
            this.#settings.get_boolean(SETTINGS_KEYS.ALLOW_ZERO_BRIGHTNESS),
        );
        feature.current = safeValue;

        let ok = true;
        if (display.id === INTERNAL_DISPLAY_ID) {
            ok = setInternalBrightness(this.#brightnessManager, safeValue);
        } else {
            this.#ddcClient.setDisplayFeature(display.id, featureId, safeValue);
        }

        return {
            display,
            featureId,
            ratio: safeValue / feature.max,
            ok,
        };
    }

    #findDisplay(displayId) {
        return this.#displays?.find(display => display.id === displayId);
    }

    #createResult(updates) {
        return {ratio: this.getBrightnessRatio(), updates};
    }
}
