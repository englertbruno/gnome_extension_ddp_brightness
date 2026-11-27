// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Slider from 'resource:///org/gnome/shell/ui/slider.js';
import {formatPercent} from './formatPercent.js';
import {SliderValueSync} from './sliderValueSync.js';

/**
 * Popup-menu row with a title and the percentage on one line and the slider
 * below across the row. The row does not activate, so a click beside the
 * slider leaves the menu open.
 */
const TitledSliderItem = GObject.registerClass(
    class TitledSliderItem extends PopupMenu.PopupBaseMenuItem {
        /**
         * @param {object} options - Row construction options.
         * @param {string} options.title - Title, such as a display's name.
         * @param {string} [options.titleStyleClass] - Style class of the title, such as the display chip.
         * @param {number} options.value - Initial normalized slider value.
         * @param {boolean} options.showValueLabel - Show the percentage.
         * @param {(value: number) => void} options.onValueChanged - User input only.
         * @param {string} options.accessibleName - Actor and slider label.
         */
        _init({
            title,
            titleStyleClass = '',
            value,
            showValueLabel,
            onValueChanged,
            accessibleName,
        }) {
            super._init({activate: false, can_focus: false});
            this.add_style_class_name('brightness-slider-item');

            const content = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                x_expand: true,
            });
            this.header = new St.BoxLayout({style_class: 'brightness-slider-header'});
            this._titleLabel = new St.Label({
                text: title,
                style_class: titleStyleClass,
                // Expand to push the percentage right, but hug the text so a
                // title background does not stretch across the row.
                x_expand: true,
                x_align: Clutter.ActorAlign.START,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._percentLabel = new St.Label({
                text: formatPercent(value),
                style_class: 'brightness-percent',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this.header.add_child(this._titleLabel);
            this.header.add_child(this._percentLabel);
            content.add_child(this.header);
            this._percentLabel.visible = showValueLabel;

            this.slider = new Slider.Slider(value);
            this.accessible_name = accessibleName.trim();
            this.slider.accessible_name = this.accessible_name;
            content.add_child(this.slider);
            this.add_child(content);

            this._valueSync = new SliderValueSync(this.slider, userValue => {
                this._percentLabel.text = formatPercent(userValue);
                onValueChanged(userValue);
            });
        }

        destroy() {
            this._valueSync.destroy();
            this._valueSync = null;
            this.header = null;
            this._titleLabel = null;
            this._percentLabel = null;
            this.slider = null;
            super.destroy();
        }

        /**
         * Present an effective value without emitting another user action.
         *
         * @param {number} sliderValue - Value between zero and one.
         */
        syncFromValue(sliderValue) {
            this._valueSync.syncFromValue(sliderValue);
            this._percentLabel.text = formatPercent(this.slider.value);
        }
    },
);

export default TitledSliderItem;
