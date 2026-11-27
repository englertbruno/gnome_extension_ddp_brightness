// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/** Own delayed brightness feedback and publish it through Shell's shared OSD. */

import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {clamp} from '../shared/numberUtils.js';
import {SETTINGS_KEYS} from '../shared/settings.js';
import {createBrightnessIcon} from './icons.js';
import {getDisplayLabels} from './displayLabel.js';
import {formatPercent} from './slider/formatPercent.js';

const DISPLAY_OSD_DELAY_MS = 120;

export class BrightnessOsd {
    #settings;
    #coordinator;
    /** One trailing feedback source per display; unrelated displays do not replace each other. */
    #displayTimeouts = new Map();

    /**
     * @param {object} params - Dependencies.
     * @param {Gio.Settings} params.settings - Extension settings.
     * @param {import('../services/display/displayFeatureCoordinator.js').DisplayFeatureCoordinator} params.coordinator - Its scanned displays, among which a name is unique.
     */
    constructor({settings, coordinator}) {
        this.#settings = settings;
        this.#coordinator = coordinator;
    }

    showBulk(valueRatio) {
        const ratio = clamp(valueRatio, 0, 1);
        const label = this.#settings.get_boolean(SETTINGS_KEYS.SHOW_VALUE_LABEL)
            ? formatPercent(ratio)
            : null;
        this.#publish(label, ratio);
    }

    /**
     * Replace pending feedback for this display with its latest effective value.
     * Labels and preferences are read when feedback is shown.
     *
     * @param {import('../services/display/display.js').DisplayInfo} display - Display to label.
     * @param {number} valueRatio - Effective brightness from zero through one.
     */
    scheduleDisplay(display, valueRatio) {
        const {id} = display;
        const ratio = clamp(valueRatio, 0, 1);
        const pendingSourceId = this.#displayTimeouts.get(id);
        if (pendingSourceId) {
            GLib.Source.remove(pendingSourceId);
        }
        const sourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DISPLAY_OSD_DELAY_MS, () => {
            this.#displayTimeouts.delete(id);
            const name = getDisplayLabels(display, this.#coordinator.scannedDisplays).label;
            let label = name;
            if (this.#settings.get_boolean(SETTINGS_KEYS.SHOW_VALUE_LABEL)) {
                /* Translators: A display's name and its brightness in the on-screen feedback,
                   joined by a middle dot, such as “Dell · DP-1 · 70%”. */
                label = _('%1$s · %2$s').format(name, formatPercent(ratio));
            }
            this.#publish(label, ratio);
            return GLib.SOURCE_REMOVE;
        });
        this.#displayTimeouts.set(id, sourceId);
    }

    /** Cancel feedback superseded by a silent or bulk brightness update. */
    cancelDisplay(displayId) {
        const sourceId = this.#displayTimeouts.get(displayId);
        if (sourceId) {
            GLib.Source.remove(sourceId);
            this.#displayTimeouts.delete(displayId);
        }
    }

    /** Release every pending source before the menu is replaced or its controller is destroyed. */
    cancelPending() {
        for (const sourceId of this.#displayTimeouts.values()) {
            GLib.Source.remove(sourceId);
        }
        this.#displayTimeouts.clear();
    }

    #publish(label, ratio) {
        if (!this.#settings.get_boolean(SETTINGS_KEYS.SHOW_OSD)) {
            return;
        }
        Main.osdWindowManager.showAll(createBrightnessIcon(), label, ratio, 1);
    }
}
