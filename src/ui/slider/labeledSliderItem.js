// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Slider from 'resource:///org/gnome/shell/ui/slider.js';
import {formatPercent} from './formatPercent.js';
import {SliderValueSync} from './sliderValueSync.js';

/**
 * Popup-menu row containing an icon or badge, slider, and percentage on one
 * line: the contrast and colour rows below a display's brightness row.
 */
const LabeledSliderItem = GObject.registerClass(
    class LabeledSliderItem extends PopupMenu.PopupBaseMenuItem {
        /**
         * @param {object} options - Row construction options.
         * @param {number} options.value - Initial normalized slider value.
         * @param {boolean} options.showValueLabel - Show percentage text.
         * @param {(value: number) => void} options.onValueChanged - User input only.
         * @param {Gio.Icon} [options.gicon] - Leading icon.
         * @param {string} [options.badgeText] - Text used when no icon is supplied.
         * @param {string} [options.badgeStyleClass] - Additional badge CSS class.
         * @param {string} options.accessibleName - Actor and slider label.
         */
        _init({value, showValueLabel, onValueChanged, ...params}) {
            super._init({can_focus: false});
            this.add_style_class_name('brightness-labeled-slider-item');
            this.showValueLabel = showValueLabel;

            this.icon = null;
            if (params.gicon) {
                this.icon = new St.Icon({
                    gicon: params.gicon,
                    style_class: 'brightness-slider-icon',
                });
                this.add_child(this.icon);
            }
            this.badge = null;
            if (!this.icon && params.badgeText) {
                this.badge = new St.Label({
                    text: String(params.badgeText),
                    style_class: 'brightness-slider-badge',
                    y_align: Clutter.ActorAlign.CENTER,
                });
                if (params.badgeStyleClass) {
                    this.badge.add_style_class_name(params.badgeStyleClass);
                }
                this.add_child(this.badge);
            }

            this.slider = new Slider.Slider(value);
            const accessibleName = params.accessibleName.trim();
            this.accessible_name = accessibleName;
            this.slider.accessible_name = accessibleName;
            this.add_child(this.slider);

            this.valueLabel = new St.Label({
                style_class: 'brightness-value-label',
                y_align: Clutter.ActorAlign.CENTER,
            });
            this.add_child(this.valueLabel);

            this._updateSliderLabel(value);
            this._valueSync = new SliderValueSync(this.slider, userValue => {
                this._updateSliderLabel(userValue);
                onValueChanged(userValue);
            });
        }

        destroy() {
            this._valueSync.destroy();
            this._valueSync = null;
            this.icon = null;
            this.badge = null;
            this.valueLabel = null;
            this.slider = null;
            super.destroy();
        }

        _updateSliderLabel(sliderValue) {
            this.valueLabel.text = formatPercent(sliderValue);
            this.valueLabel.visible = this.showValueLabel;
        }

        /**
         * Present an effective value without emitting another user action.
         *
         * @param {number} sliderValue - Value between zero and one.
         */
        syncFromValue(sliderValue) {
            this._valueSync.syncFromValue(sliderValue);
            this._updateSliderLabel(this.slider.value);
        }
    },
);

export default LabeledSliderItem;
