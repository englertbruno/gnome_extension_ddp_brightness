// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import {approximatelyEqual, clamp} from '../../shared/numberUtils.js';

/** Separates user input on a Shell slider from values the extension presents on it. */
export class SliderValueSync {
    #slider;
    #pendingValue = null;
    #valueSignalId;

    /**
     * @param {import('resource:///org/gnome/shell/ui/slider.js').Slider} slider - Slider to watch.
     * @param {(value: number) => void} onUserInput - Called with each value the user sets.
     */
    constructor(slider, onUserInput) {
        this.#slider = slider;
        this.#valueSignalId = slider.connect('notify::value', () => {
            const value = slider.value;
            const synchronized =
                this.#pendingValue !== null && approximatelyEqual(value, this.#pendingValue);
            this.#pendingValue = null;
            if (!synchronized) {
                onUserInput(value);
            }
        });
    }

    /**
     * Present an effective value without reporting it as user input.
     *
     * @param {number} sliderValue - Value between zero and one.
     */
    syncFromValue(sliderValue) {
        const value = clamp(sliderValue, 0, 1);
        if (approximatelyEqual(this.#slider.value, value)) {
            return;
        }
        // GObject can defer a reentrant notify until the input handler returns,
        // so match the notification by value instead of a flag reset here.
        this.#pendingValue = value;
        this.#slider.value = value;
    }

    destroy() {
        this.#slider.disconnect(this.#valueSignalId);
        this.#slider = null;
    }
}
