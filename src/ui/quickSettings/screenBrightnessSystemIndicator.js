// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';
import BrightnessMenuController from '../brightnessMenuController.js';
import {createBrightnessIcon} from '../icons.js';

/** Quick Settings tile whose menu holds the brightness controls. */
const ScreenBrightnessQuickMenu = GObject.registerClass(
    class ScreenBrightnessQuickMenu extends QuickSettings.QuickMenuToggle {
        _init(params) {
            super._init({
                title: _('Display Brightness'),
                /* Translators: The subtitle of the Quick Settings tile. */
                subtitle: _('Monitor controls'),
                gicon: createBrightnessIcon(),
                toggleMode: false,
            });
            this.accessible_name = _('Display Brightness');
            this.controller = new BrightnessMenuController({
                ...params,
                host: this,
                menu: this.menu,
                inQuickSettings: true,
            });
            // The tile has nothing to toggle, so clicking it opens the menu.
            this.connectObject('clicked', () => this.menu.open(), this);
        }

        destroy() {
            this.controller.destroy();
            this.controller = null;
            // Quick Settings reparents the menu into its overlay, so the menu
            // is not destroyed with the tile.
            this.menu.destroy();
            super.destroy();
        }
    },
);

/**
 * Adds the brightness tile to Quick Settings. It has no top bar icon.
 *
 * @param {object} params - Controller dependencies other than `host` and `menu`.
 */
const ScreenBrightnessSystemIndicator = GObject.registerClass(
    class ScreenBrightnessSystemIndicator extends QuickSettings.SystemIndicator {
        _init(params) {
            super._init();
            this.quickSettingsItems.push(new ScreenBrightnessQuickMenu(params));
        }

        /** The tile's controller, which the tile creates and destroys. */
        get controller() {
            return this.quickSettingsItems[0].controller;
        }

        destroy() {
            for (const item of this.quickSettingsItems.splice(0)) {
                item.destroy();
            }
            super.destroy();
        }
    },
);

export default ScreenBrightnessSystemIndicator;
