// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Rows of the brightness menu. The view fills a PopupMenu that
 * its host owns; input reaches the controller through handler callbacks.
 */

import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {summarizeErrorText} from '../../services/errorUtils.js';
import {DISPLAY_FEATURES, DISPLAY_QUERY_STATUS} from '../../services/display/display.js';
import TitledSliderItem from '../slider/titledSliderItem.js';
import {selectDisplayView} from '../displayView.js';
import LinkToggleButton from '../linkToggleButton.js';
import {createDisplayRows} from './sliderBuilder.js';

function createStaticItem(text) {
    return new PopupMenu.PopupMenuItem(text, {
        reactive: false,
        can_focus: false,
    });
}

/** A menu item that calls `onActivate`; destroying the item releases the handler. */
function createActionItem(text, onActivate) {
    const item = new PopupMenu.PopupMenuItem(text);
    item.connectObject('activate', () => onActivate(), item);
    return item;
}

export default class BrightnessMenuView {
    #menu;
    #showBrightness;
    #handlers;
    /**
     * The "Displays" heading with the link toggle, or null without brightness
     * sliders. It outlives renders, so its toggle can replace the rows while
     * it handles a click.
     */
    #heading = null;
    /** The heading's link toggle, shown while two or more displays can be linked. */
    #linkButton = null;
    /** Rows below the heading; every render replaces them. */
    #rows = [];
    #featureSliders = [];
    #mainSlider = null;

    /**
     * @param {object} params - Dependencies.
     * @param {object} params.menu - PopupMenu that receives the rows.
     * @param {boolean} params.showBrightness - Show the heading and the brightness sliders; false
     *     in the Quick Settings tile's menu, whose brightness rows are in Quick Settings.
     * @param {object} params.handlers - Input callbacks of the controller.
     */
    constructor({menu, showBrightness, handlers}) {
        this.#menu = menu;
        this.#showBrightness = showBrightness;
        this.#handlers = handlers;
        this.#menu.box.add_style_class_name('brightness-menu');
        if (showBrightness) {
            /* Translators: The title of the menu's display controls, beside the button that
               links the displays. */
            this.#heading = new PopupMenu.PopupSeparatorMenuItem(_('Displays'));
            // The link toggle makes the heading taller than its text.
            this.#heading.label.y_align = Clutter.ActorAlign.CENTER;
            this.#linkButton = new LinkToggleButton({
                style_class: 'icon-button brightness-link-button',
                visible: false,
            });
            // The button has switched `checked` when it emits `clicked`.
            this.#linkButton.connectObject(
                'clicked',
                () => handlers.onLinkDisplaysToggled(this.#linkButton.checked),
                this.#linkButton,
            );
            this.#heading.add_child(this.#linkButton);
            this.#menu.addMenuItem(this.#heading);
        }
    }

    /** Replace the current rows with a non-interactive loading message. */
    showLoading() {
        this.#destroyRows();
        this.#linkButton?.hide();
        this.#addRow(createStaticItem(_('Loading displays…')));
    }

    /**
     * Render the latest display model and action rows.
     *
     * @param {object} model - Display detection result.
     * @param {object[]} model.displays - Detected display models.
     * @param {object[]} model.scannedDisplays - The last scan's external displays, among which names are unique.
     * @param {string} model.detectStatus - A DISPLAY_QUERY_STATUS value.
     * @param {string|null} model.detectErrorText - Detection diagnostics.
     * @param {number} model.brightnessRatio - Current aggregate brightness.
     * @param {boolean} model.allMonitorsHidden - The scan found monitors, but all are hidden.
     * @param {object} config - Presentation configuration.
     * @param {boolean} config.linkDisplays - The link-displays setting.
     * @param {boolean} config.showValueLabel - Show percentage labels.
     * @param {string[]} config.featureIds - Features selected by OptionalControls for individual display rows.
     * @param {boolean} config.showLogButton - Show log action.
     */
    render(model, config) {
        const {
            displays,
            scannedDisplays,
            detectStatus,
            detectErrorText,
            brightnessRatio,
            allMonitorsHidden,
        } = model;
        const {brightnessDisplays, canLink, linked} = selectDisplayView(
            displays,
            config.linkDisplays,
        );

        // Destroying the rows drops the keyboard focus; the menu's first control takes it.
        const focus = global.stage.key_focus;
        const refocus = focus !== null && this.#menu.box.contains(focus);
        this.#destroyRows();
        if (this.#linkButton) {
            this.#linkButton.visible = canLink;
            this.#linkButton.checked = linked;
        }

        const rows = [];
        if (!linked) {
            const featureIds = this.#showBrightness
                ? config.featureIds
                : config.featureIds.filter(id => id !== DISPLAY_FEATURES.BRIGHTNESS);
            for (const display of brightnessDisplays) {
                const {rows: displayRows, sliders} = createDisplayRows(
                    display,
                    scannedDisplays,
                    featureIds,
                    config,
                    this.#handlers.onFeatureValueChanged,
                );
                rows.push(...displayRows);
                this.#featureSliders.push(...sliders);
            }
        } else if (this.#showBrightness) {
            this.#mainSlider = new TitledSliderItem({
                /* Translators: The title of the slider that sets every display while they are
                   linked. */
                title: _('All displays'),
                value: brightnessRatio,
                showValueLabel: config.showValueLabel,
                accessibleName: _('Brightness for all displays'),
                onValueChanged: this.#handlers.onAllBrightnessRatioChanged,
            });
            rows.push(this.#mainSlider);
        }
        if (detectStatus === DISPLAY_QUERY_STATUS.MISSING_BINARY) {
            rows.push(this.#createMissingBinaryItem());
        } else if (detectStatus === DISPLAY_QUERY_STATUS.FAILED) {
            rows.push(this.#createDetectFailedItem(detectErrorText));
        } else if (displays.length === 0) {
            rows.push(
                createStaticItem(
                    allMonitorsHidden
                        ? _('All monitors are hidden in Settings')
                        : _('No monitors detected'),
                ),
            );
        }
        if (rows.length > 0) {
            rows.push(new PopupMenu.PopupSeparatorMenuItem());
        }
        rows.push(...this.#createActionItems(config.showLogButton));
        for (const row of rows) {
            this.#addRow(row);
        }
        if (refocus) {
            this.#menu.actor.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
        }
    }

    /**
     * Apply all coordinator results without triggering display writes.
     *
     * @param {import('../../services/display/displayFeatureCoordinator.js').DisplayUpdate} result - Prepared update.
     */
    syncFeatures(result) {
        for (const update of result.updates) {
            for (const {displayId, featureId, slider} of this.#featureSliders) {
                if (displayId !== update.display.id || featureId !== update.featureId) {
                    continue;
                }
                slider.syncFromValue(update.ratio);
            }
        }
        if (this.#mainSlider) {
            this.#mainSlider.syncFromValue(result.ratio);
        }
    }

    #addRow(row) {
        this.#menu.addMenuItem(row);
        this.#rows.push(row);
    }

    /** Destroy the rows below the heading, which also disconnects their handlers. */
    #destroyRows() {
        for (const row of this.#rows) {
            row.destroy();
        }
        this.#rows = [];
        this.#featureSliders = [];
        this.#mainSlider = null;
    }

    #createActionItems(showLogButton) {
        const items = [
            createActionItem(_('Reload Displays'), () => this.#handlers.onReloadDisplays()),
        ];
        if (showLogButton) {
            items.push(
                /* Translators: A menu item that opens the troubleshooting log. */
                createActionItem(_('Logs'), () => this.#handlers.onOpenLog()),
            );
        }
        items.push(
            /* Translators: A menu item that opens the extension's preferences. */
            createActionItem(_('Settings'), () => this.#handlers.onOpenPreferences()),
        );
        return items;
    }

    #createMissingBinaryItem() {
        /* Translators: Keep “ddcutil”, the name of a program. */
        return createActionItem(_('ddcutil executable not found'), () =>
            this.#handlers.onOpenInstallInstructions(),
        );
    }

    #createDetectFailedItem(errorText) {
        const summary = summarizeErrorText(errorText);
        if (!summary) {
            return createStaticItem(_('Could not detect monitors via ddcutil'));
        }
        return createStaticItem(
            /* Translators: %s is the error that ddcutil reported, in English. */
            _('Could not detect monitors: %s').format(summary),
        );
    }

    /** Destroy the rows; the host destroys the menu itself. */
    destroy() {
        this.#destroyRows();
        if (this.#heading) {
            this.#heading.destroy();
            this.#heading = null;
            this.#linkButton = null;
        }
        this.#menu.box.remove_style_class_name('brightness-menu');
        this.#menu = null;
    }
}
