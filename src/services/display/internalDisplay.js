// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview The built-in panel, controlled through GNOME Shell's
 * BrightnessManager. Its global scale runs from 0 to 1; the menu uses percent.
 */

import {DISPLAY_FEATURES, DISPLAY_KIND, INTERNAL_DISPLAY_ID} from './display.js';

/**
 * @param {object} brightnessManager - `Main.brightnessManager`.
 * @returns {import('./display.js').DisplayInfo|null} The built-in display, or
 *     null while no active monitor has a backlight (Shell then has no global scale).
 */
export function getInternalDisplay(brightnessManager) {
    const scale = brightnessManager.globalScale;
    if (!scale) {
        return null;
    }

    return {
        id: INTERNAL_DISPLAY_ID,
        kind: DISPLAY_KIND.INTERNAL,
        manufacturer: null,
        name: null,
        connector: null,
        features: {
            [DISPLAY_FEATURES.BRIGHTNESS]: {
                current: Math.round(scale.value * 100),
                max: 100,
            },
        },
    };
}

/**
 * Set built-in brightness. Shell applies it and emits `user-update`.
 *
 * @param {object} brightnessManager - `Main.brightnessManager`.
 * @param {number} percent - Brightness from 0 through 100.
 * @returns {boolean} False when there is no backlight to set.
 */
export function setInternalBrightness(brightnessManager, percent) {
    const scale = brightnessManager.globalScale;
    if (!scale) {
        return false;
    }

    scale.value = percent / 100;
    return true;
}
