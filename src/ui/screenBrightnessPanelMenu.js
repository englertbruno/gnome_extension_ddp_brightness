// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import St from 'gi://St';
import GObject from 'gi://GObject';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import BrightnessMenuController from './brightnessMenuController.js';
import {createBrightnessIcon} from './icons.js';

/**
 * Top bar button with the brightness menu.
 *
 * @param {object} params - Controller dependencies other than `host` and `menu`.
 */
const ScreenBrightnessPanelMenu = GObject.registerClass(
    class ScreenBrightnessPanelMenu extends PanelMenu.Button {
        _init(params) {
            /* Translators: The top bar button's name for screen readers, not the extension's name;
               translate it. */
            super._init(0.5, _('Adjust Display Brightness'));
            this.add_style_class_name('brightness-indicator');

            this.add_child(
                new St.Icon({
                    gicon: createBrightnessIcon(),
                    style_class: 'system-status-icon',
                }),
            );

            this.controller = new BrightnessMenuController({
                ...params,
                host: this,
                menu: this.menu,
            });
        }

        destroy() {
            this.controller.destroy();
            this.controller = null;
            super.destroy();
        }
    },
);

export default ScreenBrightnessPanelMenu;
