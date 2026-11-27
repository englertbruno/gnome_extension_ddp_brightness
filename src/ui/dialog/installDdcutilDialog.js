// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {createBrightnessIcon} from '../icons.js';
import {createScrollableSelectableText} from './selectableText.js';

/** Modal dialog with the commands that install ddcutil on the user's system. */
const InstallDdcutilDialog = GObject.registerClass(
    class InstallDdcutilDialog extends ModalDialog.ModalDialog {
        _init({instructionsText}) {
            // The dialog manager reuses the dialog and destroys it on teardown.
            super._init({destroyOnClose: false});

            this.setButtons([
                {
                    label: _('OK'),
                    action: () => this.close(),
                    key: Clutter.KEY_Escape,
                },
            ]);

            const box = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'brightness-install-dialog-box',
            });
            const icon = new St.Icon({
                gicon: createBrightnessIcon(),
                style_class: 'system-status-icon',
            });
            box.add_child(icon);

            const copyHint = new St.Label({
                /* Translators: Ctrl+C is the copy shortcut; name the keys as keyboards in your
                   language label them. */
                text: _('Select the text below and press Ctrl+C to copy it'),
                x_align: Clutter.ActorAlign.START,
                style_class: 'brightness-selectable-text-hint',
            });
            copyHint.clutter_text.line_wrap = true;
            box.add_child(copyHint);

            const selectableText = createScrollableSelectableText({
                text: instructionsText,
                accessibleName: _('ddcutil installation instructions'),
                yExpand: true,
                scrollStyleClass: 'brightness-install-dialog-scroll',
            });
            box.add_child(selectableText.scrollView);

            this.contentLayout.add_child(box);
        }
    },
);

export default InstallDdcutilDialog;
