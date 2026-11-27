// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/** Clamp a number to an inclusive range. */
export function clamp(value, lower, upper) {
    return Math.min(upper, Math.max(lower, value));
}

/** Compare slider ratios, whose stored value can differ slightly from the one set. */
export function approximatelyEqual(first, second) {
    return Math.abs(first - second) <= 0.0001;
}
