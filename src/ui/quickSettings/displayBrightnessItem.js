// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as QuickSettings from 'resource:///org/gnome/shell/ui/quickSettings.js';
import * as Slider from 'resource:///org/gnome/shell/ui/slider.js';
import {createBrightnessIcon} from '../icons.js';
import LinkToggleButton from '../linkToggleButton.js';
import {SliderValueSync} from '../slider/sliderValueSync.js';

/**
 * Quick Settings item with a title above a brightness slider. The slider line
 * is built like Shell's QuickSlider, which has no title. The first item also
 * holds the link toggle, at the end of its title line.
 */
const DisplayBrightnessItem = GObject.registerClass(
    class DisplayBrightnessItem extends QuickSettings.QuickSettingsItem {
        /**
         * @param {object} params - Row contents.
         * @param {string} params.label - Visible title, such as the display name.
         * @param {string} params.accessibleName - Slider name for screen readers.
         * @param {number} params.value - Initial brightness ratio.
         * @param {(value: number) => void} params.onValueChanged - User input only.
         * @param {{linked: boolean, onToggled: (linked: boolean) => void}|null} params.link - State of the
         *     link toggle and its callback for user input, or null for an item without the toggle.
         */
        _init({label, accessibleName, value, onValueChanged, link}) {
            super._init({
                style_class: 'quick-slider',
                can_focus: false,
                reactive: false,
            });

            const box = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                x_expand: true,
            });
            this.set_child(box);
            const title = new St.Label({
                text: label,
                style_class: 'brightness-quick-slider-label',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this.label_actor = title;
            this.linkToggle = null;
            if (link) {
                this.linkToggle = new LinkToggleButton({
                    style_class: 'icon-button flat brightness-link-toggle',
                    checked: link.linked,
                    y_align: Clutter.ActorAlign.CENTER,
                });
                this.linkToggle.connectObject(
                    'clicked',
                    () => link.onToggled(this.linkToggle.checked),
                    this,
                );
                const titleLine = new St.BoxLayout({x_expand: true});
                titleLine.add_child(title);
                titleLine.add_child(this.linkToggle);
                box.add_child(titleLine);
            } else {
                box.add_child(title);
            }

            const line = new St.BoxLayout({
                style_class: 'brightness-quick-slider-line',
                x_expand: true,
            });
            box.add_child(line);
            line.add_child(
                new St.Bin({
                    style_class: 'icon-button flat',
                    child: new St.Icon({gicon: createBrightnessIcon()}),
                }),
            );

            this.slider = new Slider.Slider(value);
            this.slider.accessible_name = accessibleName;
            // The slider takes the keyboard focus; its bin shows it.
            const sliderBin = new St.Bin({
                style_class: 'slider-bin',
                child: this.slider,
                reactive: true,
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            line.add_child(sliderBin);
            this.slider.connectObject(
                'key-focus-in',
                () => sliderBin.add_style_pseudo_class('focus'),
                'key-focus-out',
                () => sliderBin.remove_style_pseudo_class('focus'),
                this,
            );

            this._valueSync = new SliderValueSync(this.slider, onValueChanged);
        }

        destroy() {
            this._valueSync.destroy();
            this._valueSync = null;
            this.slider = null;
            this.linkToggle = null;
            super.destroy();
        }

        /**
         * Present an effective value without emitting user input.
         *
         * @param {number} sliderValue - Value between zero and one.
         */
        syncFromValue(sliderValue) {
            this._valueSync.syncFromValue(sliderValue);
        }
    },
);

export default DisplayBrightnessItem;
