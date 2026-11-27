// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview The content of the preferences: the sidebar pages, their
 * groups and the rows in each, with their translated texts.
 */

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {OPTIONAL_CONTROL_STATUS, SETTINGS_KEYS, SETTING_RANGES} from '../shared/settings.js';

const DDCUTIL_QUEUE_MS_RANGE = SETTING_RANGES[SETTINGS_KEYS.DDCUTIL_QUEUE_MS];
const KEYBOARD_STEP_RANGE = SETTING_RANGES[SETTINGS_KEYS.KEYBOARD_STEP_PERCENT];
const SCROLL_STEP_RANGE = SETTING_RANGES[SETTINGS_KEYS.SCROLL_STEP_PERCENT];

/**
 * @typedef {object} PreferenceRowDefinition
 *
 * Declarative input consumed by `buildRow()` in rowBinders.js.
 * Properties not used by a row kind are omitted.
 *
 * @property {'switch'|'int-spin'|'double-spin'|'entry'|'shortcut'|'combo'|'monitor-switches'} kind
 * @property {string} key - Gio.Settings key bound to the row. A
 *     monitor-switches row stores in it the keys of monitors whose switch is
 *     off.
 * @property {string} [detectedMonitorsKey] - Setting with the `(key, label)`
 *     pairs that a monitor-switches row shows as switches.
 * @property {string} title
 * @property {string} [subtitle]
 * @property {number} [lower] - Minimum value for numeric rows.
 * @property {number} [upper] - Maximum value for numeric rows.
 * @property {number} [stepIncrement] - Step size for numeric rows.
 * @property {string[]} [options] - Labels stored by index for combo rows.
 * @property {'shell-argv'} [validation] - Optional entry validation mode.
 * @property {string} [statusKey] - Setting containing a runtime support state.
 * @property {Record<string, string>} [statusMessages] - Warning subtitles by
 *     runtime support state.
 */

/**
 * @typedef {object} PreferenceGroupDefinition
 *
 * Rows shown as one list on a page.
 *
 * @property {string} [title]
 * @property {string} [description]
 * @property {PreferenceRowDefinition[]} rows
 */

/**
 * @typedef {object} PreferencePageDefinition
 *
 * One section of the preferences: an entry in the sidebar and the page that
 * the entry shows.
 *
 * @property {string} title
 * @property {string} iconName - Symbolic icon of the sidebar entry.
 * @property {PreferenceGroupDefinition[]} groups
 */

/** Create the page that chooses the controlled displays and their controls. */
function createDisplaysPage() {
    return {
        /* Translators: The title of a section of the preferences. */
        title: _('Displays'),
        iconName: 'video-display-symbolic',
        groups: [
            {
                rows: [
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.LINK_DISPLAYS,
                        title: _('Link Displays'),
                        subtitle: _(
                            'Show one slider for all displays instead of one for each. Contrast and RGB controls are hidden while displays are linked.',
                        ),
                    },
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.SHOW_INTERNAL_SLIDER,
                        title: _('Include Built-In Display'),
                        subtitle: _('Control the built-in display alongside external monitors'),
                    },
                    {
                        kind: 'monitor-switches',
                        key: SETTINGS_KEYS.HIDDEN_MONITORS,
                        detectedMonitorsKey: SETTINGS_KEYS.DETECTED_MONITORS,
                        title: _('External Monitors'),
                        subtitle: _('Choose which external monitors the extension controls'),
                    },
                ],
            },
            {
                title: _('Extra Controls'),
                rows: [
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.SHOW_CONTRAST_SLIDER,
                        title: _('Show Contrast Controls'),
                        subtitle: _(
                            'Add per-display controls for monitors that report contrast support',
                        ),
                        statusKey: SETTINGS_KEYS.CONTRAST_CONTROL_STATUS,
                        statusMessages: {
                            [OPTIONAL_CONTROL_STATUS.UNAVAILABLE]: _(
                                'No compatible contrast controls were available on the last check. Turn this option off and on to check again.',
                            ),
                            [OPTIONAL_CONTROL_STATUS.NO_DISPLAYS]: _(
                                'Contrast support could not be checked because no compatible external display was available. Connect a monitor, then turn this option off and on to retry.',
                            ),
                            [OPTIONAL_CONTROL_STATUS.CHECK_FAILED]: _(
                                'Contrast support could not be checked. Turn this option off and on to retry.',
                            ),
                        },
                    },
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.SHOW_COLOR_SLIDERS,
                        title: _('Show RGB Controls'),
                        subtitle: _('Add per-display red, green, and blue controls when supported'),
                        statusKey: SETTINGS_KEYS.COLOR_CONTROL_STATUS,
                        statusMessages: {
                            [OPTIONAL_CONTROL_STATUS.UNAVAILABLE]: _(
                                'No compatible RGB controls were available on the last check. Turn this option off and on to check again.',
                            ),
                            [OPTIONAL_CONTROL_STATUS.NO_DISPLAYS]: _(
                                'RGB support could not be checked because no compatible external display was available. Connect a monitor, then turn this option off and on to retry.',
                            ),
                            [OPTIONAL_CONTROL_STATUS.CHECK_FAILED]: _(
                                'RGB support could not be checked. Turn this option off and on to retry.',
                            ),
                        },
                    },
                ],
            },
        ],
    };
}

/** Create the page for the indicator, labels and on-screen feedback. */
function createAppearancePage() {
    return {
        title: _('Appearance'),
        iconName: 'preferences-desktop-appearance-symbolic',
        groups: [
            {
                rows: [
                    {
                        kind: 'combo',
                        key: SETTINGS_KEYS.BUTTON_LOCATION,
                        title: _('Indicator location'),
                        subtitle: _(
                            'Show a menu in the top bar, or brightness sliders and a menu tile in Quick Settings',
                        ),
                        options: [
                            /* Translators: Use the name that GNOME Shell's own translation gives
                               the top bar. */
                            _('Top bar'),
                            /* Translators: Use the name that GNOME Shell's own translation gives
                               Quick Settings. */
                            _('Quick Settings'),
                        ],
                    },
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.SHOW_VALUE_LABEL,
                        title: _('Show Percentages'),
                        /* Translators: The on-screen feedback is the popup that shows the level
                           when brightness changes. */
                        subtitle: _('Show percentages beside sliders and in on-screen feedback'),
                    },
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.SHOW_OSD,
                        title: _('Show On-Screen Feedback'),
                        subtitle: _(
                            'Show extension feedback. GNOME may still show feedback for the built-in display.',
                        ),
                    },
                ],
            },
        ],
    };
}

/** Create the page for the global shortcuts and the scroll step. */
function createKeyboardAndMousePage() {
    return {
        title: _('Keyboard and Mouse'),
        iconName: 'input-keyboard-symbolic',
        groups: [
            {
                title: _('Keyboard Shortcuts'),
                description: _('Both shortcuts adjust all detected displays'),
                rows: [
                    {
                        kind: 'shortcut',
                        key: SETTINGS_KEYS.INCREASE_BRIGHTNESS_SHORTCUT,
                        title: _('Increase brightness of all displays'),
                    },
                    {
                        kind: 'shortcut',
                        key: SETTINGS_KEYS.DECREASE_BRIGHTNESS_SHORTCUT,
                        title: _('Decrease brightness of all displays'),
                    },
                    {
                        kind: 'int-spin',
                        key: SETTINGS_KEYS.KEYBOARD_STEP_PERCENT,
                        title: _('Shortcut step (%)'),
                        subtitle: _('Percentage points changed per shortcut press'),
                        lower: KEYBOARD_STEP_RANGE.lower,
                        upper: KEYBOARD_STEP_RANGE.upper,
                    },
                ],
            },
            {
                title: _('Mouse Wheel'),
                rows: [
                    {
                        kind: 'int-spin',
                        key: SETTINGS_KEYS.SCROLL_STEP_PERCENT,
                        title: _('Mouse-wheel step (%)'),
                        subtitle: _(
                            'Percentage points changed per wheel notch, on all displays. Touchpad scrolling is proportional.',
                        ),
                        lower: SCROLL_STEP_RANGE.lower,
                        upper: SCROLL_STEP_RANGE.upper,
                    },
                ],
            },
        ],
    };
}

/** Create the page for monitor compatibility, ddcutil and the log. */
function createTroubleshootingPage() {
    return {
        title: _('Troubleshooting'),
        iconName: 'preferences-system-symbolic',
        groups: [
            {
                title: _('Monitor Communication'),
                description: _(
                    'The defaults work for most monitors. Change these only to diagnose compatibility or communication problems.',
                ),
                rows: [
                    {
                        kind: 'combo',
                        key: SETTINGS_KEYS.BRIGHTNESS_CONTROL_METHOD,
                        title: _('External monitor brightness method'),
                        subtitle: _(
                            'Automatic is recommended. It tries standard DDC/CI brightness (VCP 0x10), then alternative backlight control (VCP 0x6B).',
                        ),
                        options: [
                            _('Automatic'),
                            /* Translators: Keep the code in parentheses. */
                            _('Standard (0x10)'),
                            /* Translators: Keep the code in parentheses. */
                            _('Alternative (0x6B)'),
                        ],
                    },
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.ALLOW_ZERO_BRIGHTNESS,
                        title: _('Allow 0% Brightness'),
                        subtitle: _(
                            'Some monitors turn the backlight off at 0% and may be difficult to recover',
                        ),
                    },
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.DISABLE_DISPLAY_STATE_CHECK,
                        title: _('Query Sleeping Displays'),
                        subtitle: _(
                            'Skip the power-state check and query every monitor. Enable only when a working monitor is missing.',
                        ),
                    },
                    {
                        kind: 'double-spin',
                        key: SETTINGS_KEYS.DDCUTIL_QUEUE_MS,
                        title: _('External monitor update delay (ms)'),
                        subtitle: _(
                            'Wait after the latest control change before sending it to the monitor. Higher values combine rapid changes into fewer commands but feel less immediate.',
                        ),
                        lower: DDCUTIL_QUEUE_MS_RANGE.lower,
                        upper: DDCUTIL_QUEUE_MS_RANGE.upper,
                        stepIncrement: 10,
                    },
                ],
            },
            {
                title: 'ddcutil',
                rows: [
                    {
                        kind: 'entry',
                        key: SETTINGS_KEYS.DDCUTIL_BINARY_PATH,
                        /* Translators: Keep “ddcutil”, the name of a program. */
                        title: _('ddcutil executable (default: ddcutil)'),
                    },
                    {
                        kind: 'entry',
                        key: SETTINGS_KEYS.DDCUTIL_ADDITIONAL_ARGS,
                        title: _('Extra ddcutil options (optional)'),
                        validation: 'shell-argv',
                    },
                ],
            },
            {
                title: _('Logs'),
                rows: [
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.VERBOSE_DEBUGGING,
                        title: _('Detailed Logging'),
                        subtitle: _(
                            'Include ddcutil diagnostics in the troubleshooting log. They may contain monitor identifiers.',
                        ),
                    },
                    {
                        kind: 'switch',
                        key: SETTINGS_KEYS.SHOW_LOG_BUTTON,
                        title: _('Show Log Menu Item'),
                        /* Translators: Quote the menu item as you translated it. */
                        subtitle: _('Add “Logs” to the brightness menu'),
                    },
                ],
            },
        ],
    };
}

/**
 * Create the preference pages in sidebar order.
 *
 * @returns {PreferencePageDefinition[]} Preference page definitions.
 */
export function createPreferencePages() {
    return [
        createDisplaysPage(),
        createAppearancePage(),
        createKeyboardAndMousePage(),
        createTroubleshootingPage(),
    ];
}
