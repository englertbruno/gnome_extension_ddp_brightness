// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {DISPLAY_FEATURES, hasReadableFeatureRange} from '../../services/display/display.js';
import {getDisplayLabels} from '../displayLabel.js';
import {createContrastIcon} from '../icons.js';
import LabeledSliderItem from '../slider/labeledSliderItem.js';
import TitledSliderItem from '../slider/titledSliderItem.js';

/**
 * Leading icon or letter badge, and screen-reader name, of each feature's
 * slider. The display's name titles the brightness row instead.
 */
const FEATURE_PRESENTATION = Object.freeze({
    [DISPLAY_FEATURES.BRIGHTNESS]: {
        /* Translators: A name for screen readers; %s is the display's accessible name, such as
           “DELL U2723QE (DP-1)”. */
        accessibleName: display => _('Brightness for %s').format(display),
    },
    [DISPLAY_FEATURES.CONTRAST]: {
        createIcon: createContrastIcon,
        /* Translators: A name for screen readers; %s is the display's accessible name, such as
           “DELL U2723QE (DP-1)”. */
        accessibleName: display => _('Contrast for %s').format(display),
    },
    [DISPLAY_FEATURES.RED]: {
        badgeText: 'R',
        badgeStyleClass: 'brightness-slider-badge-red',
        /* Translators: A name for screen readers; %s is the display's accessible name, such as
           “DELL U2723QE (DP-1)”. */
        accessibleName: display => _('Red level for %s').format(display),
    },
    [DISPLAY_FEATURES.GREEN]: {
        badgeText: 'G',
        badgeStyleClass: 'brightness-slider-badge-green',
        /* Translators: A name for screen readers; %s is the display's accessible name, such as
           “DELL U2723QE (DP-1)”. */
        accessibleName: display => _('Green level for %s').format(display),
    },
    [DISPLAY_FEATURES.BLUE]: {
        badgeText: 'B',
        badgeStyleClass: 'brightness-slider-badge-blue',
        /* Translators: A name for screen readers; %s is the display's accessible name, such as
           “DELL U2723QE (DP-1)”. */
        accessibleName: display => _('Blue level for %s').format(display),
    },
});

/** The display's name alone on a row, above its sliders when it has no brightness row. */
function createDisplayHeader(label, accessibleLabel) {
    const header = new PopupMenu.PopupMenuItem(label, {
        reactive: false,
        can_focus: false,
    });
    header.accessible_name = accessibleLabel;
    header.label.accessible_name = accessibleLabel;
    header.add_style_class_name('brightness-display-header-item');
    header.label.add_style_class_name('brightness-display-label');
    return header;
}

/**
 * @typedef {object} FeatureSlider
 * @property {string} displayId - Display whose value this row presents.
 * @property {string} featureId - Display feature whose value this row presents.
 * @property {TitledSliderItem|LabeledSliderItem} slider - Row owned by the menu.
 */

/**
 * Create one display's rows: a slider for each of `featureIds` that the display can show.
 *
 * @param {import('../../services/display/display.js').DisplayInfo} display - A cached display.
 * @param {import('../../services/display/display.js').DisplayInfo[]} scannedDisplays - The last scan's external displays, among which its name is unique.
 * @param {string[]} featureIds - Features to show, in row order.
 * @param {{showValueLabel: boolean}} config - Presentation settings.
 * @param {Function} onFeatureValueChanged - Called on user input only.
 * @returns {{rows: object[], sliders: FeatureSlider[]}} The rows in menu order, and the sliders among them.
 */
export function createDisplayRows(
    display,
    scannedDisplays,
    featureIds,
    {showValueLabel},
    onFeatureValueChanged,
) {
    const {label, accessibleLabel} = getDisplayLabels(display, scannedDisplays);
    const sliders = [];
    for (const featureId of featureIds) {
        const feature = display.features[featureId];
        if (!hasReadableFeatureRange(feature)) {
            continue;
        }
        const {current, max} = feature;
        const {createIcon, badgeText, badgeStyleClass, accessibleName} =
            FEATURE_PRESENTATION[featureId];
        const params = {
            value: current / max,
            showValueLabel,
            onValueChanged: ratio =>
                onFeatureValueChanged({
                    displayId: display.id,
                    featureId,
                    value: Math.round(ratio * max),
                }),
            accessibleName: accessibleName(accessibleLabel),
        };
        const slider =
            featureId === DISPLAY_FEATURES.BRIGHTNESS
                ? new TitledSliderItem({
                      ...params,
                      title: label,
                      titleStyleClass: 'brightness-display-label',
                  })
                : new LabeledSliderItem({
                      ...params,
                      gicon: createIcon ? createIcon() : null,
                      badgeText,
                      badgeStyleClass,
                  });
        sliders.push({displayId: display.id, featureId, slider});
    }

    const rows = sliders.map(({slider}) => slider);
    if (rows.length > 0 && sliders[0].featureId !== DISPLAY_FEATURES.BRIGHTNESS) {
        rows.unshift(createDisplayHeader(label, accessibleLabel));
    }
    return {rows, sliders};
}
