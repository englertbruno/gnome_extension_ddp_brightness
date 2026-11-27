// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Places the brightness indicator in the top bar or Quick
 * Settings, and registers the brightness keyboard shortcuts.
 */

import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import ScreenBrightnessPanelMenu from '../ui/screenBrightnessPanelMenu.js';
import ScreenBrightnessSystemIndicator from '../ui/quickSettings/screenBrightnessSystemIndicator.js';
import {BUTTON_LOCATIONS, SETTINGS_KEYS} from '../shared/settings.js';

const SHORTCUT_DIRECTIONS = Object.freeze({
    [SETTINGS_KEYS.INCREASE_BRIGHTNESS_SHORTCUT]: 1,
    [SETTINGS_KEYS.DECREASE_BRIGHTNESS_SHORTCUT]: -1,
});

export class BrightnessRuntime {
    #extension;
    #settings;
    #ddcClient;
    #logger;
    #indicator = null;
    #indicatorLocation = null;
    #keybindings = [];

    /**
     * @param {object} params - Dependencies.
     * @param {import('resource:///org/gnome/shell/extensions/extension.js').Extension} params.extension - This extension.
     * @param {Gio.Settings} params.settings - Extension settings.
     * @param {import('../services/ddc/ddcClient.js').DdcClient} params.ddcClient - External displays.
     * @param {import('../services/log.js').Logger} params.logger - Troubleshooting log.
     */
    constructor({extension, settings, ddcClient, logger}) {
        this.#extension = extension;
        this.#settings = settings;
        this.#ddcClient = ddcClient;
        this.#logger = logger;
    }

    /** Add the indicator and shortcuts. */
    start() {
        this.#settings.connectObject(
            `changed::${SETTINGS_KEYS.BUTTON_LOCATION}`,
            () => {
                // Writing the current value again also emits `changed`.
                const location = this.#settings.get_int(SETTINGS_KEYS.BUTTON_LOCATION);
                if (location !== this.#indicatorLocation) {
                    this.#replaceIndicator();
                }
            },
            this,
        );
        this.#replaceIndicator();
        this.#addKeyboardShortcuts();
    }

    stop() {
        this.#settings.disconnectObject(this);
        for (const name of this.#keybindings) {
            Main.wm.removeKeybinding(name);
        }
        this.#keybindings = [];
        this.#indicator.destroy();
        this.#indicator = null;
    }

    /** Add an indicator at the configured location, then destroy the old one. */
    #replaceIndicator() {
        const location = this.#settings.get_int(SETTINGS_KEYS.BUTTON_LOCATION);
        const params = {
            extension: this.#extension,
            settings: this.#settings,
            ddcClient: this.#ddcClient,
            logger: this.#logger,
        };
        let indicator;
        if (location === BUTTON_LOCATIONS.QUICK_SETTINGS) {
            indicator = new ScreenBrightnessSystemIndicator(params);
            Main.panel.statusArea.quickSettings.addExternalIndicator(indicator);
        } else {
            indicator = new ScreenBrightnessPanelMenu(params);
            Main.panel.addToStatusArea(this.#extension.uuid, indicator, 0, 'right');
        }

        if (this.#indicator) {
            this.#indicator.destroy();
        }
        this.#indicator = indicator;
        this.#indicatorLocation = location;
    }

    #addKeyboardShortcuts() {
        for (const [name, direction] of Object.entries(SHORTCUT_DIRECTIONS)) {
            const action = Main.wm.addKeybinding(
                name,
                this.#settings,
                Meta.KeyBindingFlags.NONE,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
                () => {
                    const stepRatio =
                        this.#settings.get_int(SETTINGS_KEYS.KEYBOARD_STEP_PERCENT) / 100;
                    this.#indicator.controller.adjustAllBrightness(direction * stepRatio);
                },
            );
            // Mutter refuses a binding only when another one already has
            // the same name; shared accelerators are accepted.
            if (action === Meta.KeyBindingAction.NONE) {
                this.#logger.warn(`keybinding name ${name} is already in use`);
                Main.notifyError(
                    _('Could not register a brightness shortcut'),
                    _('Another extension already registered a shortcut with the same name'),
                );
                continue;
            }
            this.#keybindings.push(name);
        }
    }
}
