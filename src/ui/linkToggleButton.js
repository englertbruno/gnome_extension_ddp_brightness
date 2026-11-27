// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';
import St from 'gi://St';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {createLinkIcon} from './icons.js';

/** The link toggle of the menu's "Displays" title and of the first Quick Settings row. */
const LinkToggleButton = GObject.registerClass(
    class LinkToggleButton extends St.Button {
        /**
         * @param {object} params - St.Button properties of the placement, its style class among them.
         */
        _init(params) {
            super._init({
                ...params,
                accessible_name: _('Link displays'),
                can_focus: true,
                toggle_mode: true,
                child: new St.Icon(),
            });
            this.connectObject('notify::checked', () => this._syncIcon(), this);
            this._syncIcon();
        }

        _syncIcon() {
            this.child.gicon = createLinkIcon(this.checked);
        }
    },
);

export default LinkToggleButton;
