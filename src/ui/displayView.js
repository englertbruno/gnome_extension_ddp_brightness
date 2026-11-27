// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import {DISPLAY_FEATURES, hasReadableFeatureRange} from '../services/display/display.js';

/**
 * Choose between the linked view, with one all-displays slider, and the
 * per-display view. Linking takes at least two displays with a readable
 * brightness, so a lone display gets its own controls whatever the setting.
 *
 * @param {import('../services/display/display.js').DisplayInfo[]} displays - Cached displays.
 * @param {boolean} linkDisplays - The link-displays setting.
 * @returns {{brightnessDisplays: import('../services/display/display.js').DisplayInfo[], canLink: boolean, linked: boolean}}
 *     The displays with a readable brightness, whether there are enough of
 *     them for the link toggle, and whether the linked view applies.
 */
export function selectDisplayView(displays, linkDisplays) {
    const brightnessDisplays = displays.filter(display =>
        hasReadableFeatureRange(display.features[DISPLAY_FEATURES.BRIGHTNESS]),
    );
    const canLink = brightnessDisplays.length >= 2;
    return {brightnessDisplays, canLink, linked: canLink && linkDisplays};
}
