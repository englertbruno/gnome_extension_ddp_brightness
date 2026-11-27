// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

/** Keys that applications need for navigation and editing when pressed alone. */
const NAVIGATION_KEYVALS = new Set([
    Gdk.KEY_Home,
    Gdk.KEY_Left,
    Gdk.KEY_Up,
    Gdk.KEY_Right,
    Gdk.KEY_Down,
    Gdk.KEY_Page_Up,
    Gdk.KEY_Page_Down,
    Gdk.KEY_End,
    Gdk.KEY_Tab,
    Gdk.KEY_KP_Enter,
    Gdk.KEY_Return,
    Gdk.KEY_BackSpace,
    Gdk.KEY_Mode_switch,
]);

/**
 * Name a captured key press as an accelerator, if it can be a global
 * shortcut. Without Ctrl, Alt or Super, printable and navigation keys are
 * refused because the shortcut would take them from every application.
 *
 * @param {number} keyval - Pressed key.
 * @param {Gdk.ModifierType} state - Modifier state of the key press.
 * @returns {string|null} Accelerator such as `<Control>F11`, or null.
 */
export function captureAccelerator(keyval, state) {
    const mask = state & Gtk.accelerator_get_default_mod_mask() & ~Gdk.ModifierType.LOCK_MASK;
    // Shift+Tab arrives as ISO_Left_Tab.
    const key = keyval === Gdk.KEY_ISO_Left_Tab ? Gdk.KEY_Tab : Gdk.keyval_to_lower(keyval);

    const modified = (mask & ~Gdk.ModifierType.SHIFT_MASK) !== 0;
    const printable = GLib.unichar_isprint(String.fromCodePoint(Gdk.keyval_to_unicode(key)));
    if (!modified && (printable || NAVIGATION_KEYVALS.has(key))) return null;

    // GTK refuses Tab as an accelerator key, but Shell accepts it.
    const valid = Gtk.accelerator_valid(key, mask) || (key === Gdk.KEY_Tab && modified);
    return valid ? Gtk.accelerator_name(key, mask) : null;
}

/** Whether two accelerators name the same keys, however they are spelled. */
export function acceleratorsEqual(first, second) {
    const [firstParsed, firstKey, firstMask] = Gtk.accelerator_parse(first);
    const [secondParsed, secondKey, secondMask] = Gtk.accelerator_parse(second);
    return (
        firstParsed &&
        secondParsed &&
        firstMask === secondMask &&
        Gdk.keyval_to_lower(firstKey) === Gdk.keyval_to_lower(secondKey)
    );
}
