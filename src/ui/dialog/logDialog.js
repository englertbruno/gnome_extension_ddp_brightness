// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {createBrightnessIcon} from '../icons.js';
import {createScrollableSelectableText} from './selectableText.js';

/**
 * Modal viewer for selectable extension logs.
 *
 * Scrolling is deferred until after layout so the adjustment bounds reflect
 * the newly assigned text.
 */
const LogDialog = GObject.registerClass(
    class LogDialog extends ModalDialog.ModalDialog {
        _init({logger}) {
            // The dialog manager reuses the dialog and destroys it on teardown.
            super._init({destroyOnClose: false});
            this._logger = logger;
            this._scrollIdleId = 0;

            this.setButtons([
                {
                    label: _('OK'),
                    action: () => this.close(),
                    key: Clutter.KEY_Escape,
                },
                {
                    label: _('Clear Log'),
                    action: () => {
                        this._logger.clear();
                        this._logger.info('logs cleared by user');
                    },
                },
            ]);

            const box = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                style_class: 'brightness-log-dialog-box',
                x_expand: true,
                y_expand: true,
            });

            const icon = new St.Icon({
                gicon: createBrightnessIcon(),
                style_class: 'system-status-icon',
            });
            box.add_child(icon);

            const copyHint = new St.Label({
                text: _(
                    /* Translators: Ctrl+C is the copy shortcut; name the keys as keyboards in your
                       language label them. */
                    'Select the log text and press Ctrl+C to copy it. Review monitor identifiers before sharing.',
                ),
                x_align: Clutter.ActorAlign.START,
                style_class: 'brightness-selectable-text-hint',
            });
            copyHint.clutter_text.line_wrap = true;
            box.add_child(copyHint);

            const selectableText = createScrollableSelectableText({
                text: '',
                styleClass: 'brightness-log-dialog-label',
                accessibleName: _('Extension log text'),
                lineWrap: false,
                xExpand: false,
                scrollStyleClass: 'brightness-log-dialog-scroll',
                horizontalPolicy: St.PolicyType.AUTOMATIC,
                overlayScrollbars: false,
                alignTextToStart: true,
            });
            this.label = selectableText.entry;
            this.scrollView = selectableText.scrollView;
            box.add_child(this.scrollView);
            this.contentLayout.add_child(box);
            logger.connectObject(
                'changed',
                () => {
                    if (this.mapped) {
                        this.refresh();
                    }
                },
                this,
            );
        }

        /** Show recent logs and scroll to their last line once St has laid them out. */
        refresh() {
            this.label.set_text(this._logger.formatRecent() || _('No log entries yet'));

            const adjustment = this.scrollView.get_vadjustment();
            if (this._scrollIdleId) {
                GLib.Source.remove(this._scrollIdleId);
            }
            this._scrollIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._scrollIdleId = 0;
                adjustment.value = Math.max(0, adjustment.upper - adjustment.page_size);
                return GLib.SOURCE_REMOVE;
            });
        }

        destroy() {
            if (this._scrollIdleId) {
                GLib.Source.remove(this._scrollIdleId);
                this._scrollIdleId = 0;
            }
            this._logger.disconnectObject(this);
            this._logger = null;
            this.label = null;
            this.scrollView = null;
            super.destroy();
        }
    },
);

export default LogDialog;
