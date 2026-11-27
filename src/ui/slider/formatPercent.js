// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

/**
 * The percentage that a slider row and the on-screen feedback show.
 *
 * @param {number} value - Level between zero and one.
 * @returns {string} The level in whole percent, such as “70%”.
 */
export function formatPercent(value) {
    /* Translators: A level in percent, such as “70%”, beside a slider and in the on-screen
       feedback. */
    return _('%d%%').format(Math.round(value * 100));
}
