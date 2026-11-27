// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';

/** Keys for the dialog: Tab and Shift+Tab move the focus on, Escape closes it. */
const DIALOG_KEYS = [Clutter.KEY_Tab, Clutter.KEY_ISO_Left_Tab, Clutter.KEY_Escape];

/**
 * St.Entry whose text can be selected and copied but not edited. St.Entry and
 * Clutter.Text paste, cut and delete even in text that is not editable, so
 * only Ctrl+C and the dialog keys pass; Ctrl+A, which such a Clutter.Text
 * ignores in Shell 50, selects all here.
 */
const ReadOnlyEntry = GObject.registerClass(
    class ReadOnlyEntry extends St.Entry {
        vfunc_captured_event(event) {
            const type = event.type();
            if (type !== Clutter.EventType.KEY_PRESS && type !== Clutter.EventType.KEY_RELEASE) {
                return Clutter.EVENT_PROPAGATE;
            }
            const key = event.get_key_symbol();
            if (DIALOG_KEYS.includes(key)) {
                return Clutter.EVENT_PROPAGATE;
            }
            if (event.get_state() & Clutter.ModifierType.CONTROL_MASK) {
                if (key === Clutter.KEY_c || key === Clutter.KEY_C) {
                    return Clutter.EVENT_PROPAGATE;
                }
                if (
                    (key === Clutter.KEY_a || key === Clutter.KEY_A) &&
                    type === Clutter.EventType.KEY_PRESS
                ) {
                    this.clutter_text.set_selection(0, -1);
                }
            }
            return Clutter.EVENT_STOP;
        }
    },
);

/** Create a read-only St.Entry whose text can be selected and copied. */
function createSelectableText({
    text,
    styleClass = 'brightness-selectable-text',
    accessibleName,
    lineWrap = true,
    xExpand = true,
    yExpand = false,
}) {
    const entry = new ReadOnlyEntry({
        text: String(text),
        style_class: styleClass,
        accessible_name: accessibleName,
        can_focus: true,
        reactive: true,
        x_expand: xExpand,
        y_expand: yExpand,
    });

    const textActor = entry.clutter_text;
    textActor.editable = false;
    textActor.selectable = true;
    textActor.cursor_visible = true;
    textActor.single_line_mode = false;
    textActor.line_wrap = lineWrap;

    return entry;
}

/**
 * Create a read-only St.Entry whose text can be selected and copied, in a
 * scroll view.
 *
 * @param {object} options - Options of the entry and of the scroll view.
 * @returns {{entry: St.Entry, scrollView: St.ScrollView}} The entry and its scroll view.
 */
export function createScrollableSelectableText({
    scrollStyleClass,
    horizontalPolicy = St.PolicyType.NEVER,
    overlayScrollbars = true,
    alignTextToStart = false,
    ...textOptions
}) {
    const entry = createSelectableText(textOptions);
    if (alignTextToStart) {
        entry.x_align = Clutter.ActorAlign.START;
        entry.y_align = Clutter.ActorAlign.START;
    }

    const viewport = new St.Viewport({
        x_expand: true,
        y_expand: true,
    });
    viewport.add_child(entry);

    const scrollView = new St.ScrollView({
        style_class: scrollStyleClass,
        x_expand: true,
        y_expand: true,
    });
    scrollView.set_overlay_scrollbars(overlayScrollbars);
    scrollView.set_policy(horizontalPolicy, St.PolicyType.AUTOMATIC);
    scrollView.set_child(viewport);

    return {entry, scrollView};
}
