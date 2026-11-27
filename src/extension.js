// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {BrightnessRuntime} from './runtime/brightnessRuntime.js';
import {Logger} from './services/log.js';
import {DdcClient} from './services/ddc/ddcClient.js';

export default class BrightnessExtension extends Extension {
    #logger = null;
    #ddcClient = null;
    #runtime = null;

    enable() {
        const settings = this.getSettings();
        this.#logger = new Logger();
        this.#ddcClient = new DdcClient({settings, logger: this.#logger});
        this.#runtime = new BrightnessRuntime({
            extension: this,
            settings,
            ddcClient: this.#ddcClient,
            logger: this.#logger,
        });
        this.#runtime.start();
    }

    disable() {
        this.#runtime.stop();
        this.#runtime = null;
        this.#ddcClient.destroy();
        this.#ddcClient = null;
        this.#logger = null;
    }
}
