// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {captureAccelerator} from './shortcutValidation.js';

const SHORTCUT_TEMPLATE_URI = GLib.Uri.resolve_relative(
    import.meta.url,
    './shortcutWidget.ui',
    GLib.UriFlags.NONE,
);

/**
 * Shows one global shortcut. Its button opens a dialog that captures the
 * next key press; the clear button removes the shortcut. Handler names are
 * referenced by shortcutWidget.ui.
 */
export const ShortcutWidget = GObject.registerClass(
    {
        GTypeName: 'GnomeExtensionBrightness2ShortcutWidget',
        Template: SHORTCUT_TEMPLATE_URI,
        InternalChildren: ['clear_button', 'dialog', 'shortcut_info_label'],
        Properties: {
            keybinding: GObject.ParamSpec.string(
                'keybinding',
                null,
                null,
                GObject.ParamFlags.READWRITE,
                '',
            ),
        },
    },
    class ShortcutWidget extends Gtk.Box {
        onKeybindingChanged() {
            this._clear_button.visible = this.keybinding !== '';
        }

        onSetButtonClicked() {
            this._shortcut_info_label.set_text(_('Enter the new shortcut'));
            this._dialog.present(this);
        }

        onClearButtonClicked() {
            this.keybinding = '';
        }

        onKeyPressed(_controller, keyval, _keycode, state) {
            if (keyval === Gdk.KEY_Escape) {
                this._dialog.close();
                return Gdk.EVENT_STOP;
            }

            const accelerator = captureAccelerator(keyval, state);
            if (accelerator === null) {
                this._shortcut_info_label.set_text(_('Reserved or invalid binding'));
                return Gdk.EVENT_STOP;
            }

            this.keybinding = accelerator;
            this._dialog.close();
            return Gdk.EVENT_STOP;
        }
    },
);
