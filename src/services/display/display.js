// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Display records shared by the DDC backend, the built-in
 * display and the menu, plus the value rules for writing their features.
 */

import {clamp} from '../../shared/numberUtils.js';

export const DISPLAY_KIND = Object.freeze({
    EXTERNAL: 'external',
    INTERNAL: 'internal',
});

export const INTERNAL_DISPLAY_ID = 'internal';

export const DISPLAY_QUERY_STATUS = Object.freeze({
    OK: 'ok',
    MISSING_BINARY: 'missing-binary',
    FAILED: 'failed',
});

export const DISPLAY_FEATURES = Object.freeze({
    BRIGHTNESS: 'brightness',
    CONTRAST: 'contrast',
    RED: 'red',
    GREEN: 'green',
    BLUE: 'blue',
});

export const COLOR_FEATURES = Object.freeze([
    DISPLAY_FEATURES.RED,
    DISPLAY_FEATURES.GREEN,
    DISPLAY_FEATURES.BLUE,
]);

/**
 * @typedef {object} FeatureRange
 *
 * A range whose values are null means the monitor answered, but the feature is
 * unreadable or unsupported. A feature missing from `DisplayInfo.features` was
 * not queried, or its answer was lost (for example to a timeout).
 *
 * @property {number|null} current - Current value.
 * @property {number|null} max - Maximum value reported by the display.
 */

/**
 * @typedef {object} DisplayInfo
 * @property {string} id - I2C bus number of an external display, or {@link INTERNAL_DISPLAY_ID}.
 * @property {'external'|'internal'} kind - A {@link DISPLAY_KIND} value.
 * @property {string|null} manufacturer - Manufacturer code reported by the monitor, such as `DEL`, if any.
 * @property {string|null} name - Model name reported by the monitor, if any.
 * @property {string|null} connector - DRM connector such as `card1-DP-1`, if known.
 * @property {Object<string, FeatureRange>} features - Ranges keyed by {@link DISPLAY_FEATURES} value.
 */

/**
 * @typedef {object} DisplayQueryResult
 * @property {DisplayInfo[]} displays - Displays with a readable brightness.
 * @property {'ok'|'missing-binary'|'failed'} detectStatus - A {@link DISPLAY_QUERY_STATUS} value.
 * @property {string|null} detectErrorText - Why detection failed, if it did.
 */

/** Whether a feature range can be shown as a slider. */
export function hasReadableFeatureRange(feature) {
    return (
        feature?.current !== null &&
        feature?.current !== undefined &&
        feature.max > 0 &&
        feature.current >= 0 &&
        feature.current <= feature.max
    );
}

/**
 * Name an external monitor in settings by its DRM connector, or by its I2C
 * bus when ddcutil reports no connector.
 *
 * @param {DisplayInfo} display - An external display.
 * @returns {string} A key such as `card1-DP-1` or `i2c-7`.
 */
export function getMonitorKey(display) {
    return display.connector ?? `i2c-${display.id}`;
}

/**
 * Limit a requested value to the feature's range. Brightness stays at 1 or
 * more unless zero is allowed, because some monitors switch their backlight
 * off at zero.
 *
 * @param {string} featureId - A {@link DISPLAY_FEATURES} value.
 * @param {number} value - Requested integer value.
 * @param {number} max - Maximum of the feature's range.
 * @param {boolean} allowZeroBrightness - The allow-zero-brightness setting.
 * @returns {number} The value to write.
 */
export function sanitizeFeatureValue(featureId, value, max, allowZeroBrightness) {
    const lower = featureId === DISPLAY_FEATURES.BRIGHTNESS && !allowZeroBrightness ? 1 : 0;
    return clamp(value, lower, max);
}
