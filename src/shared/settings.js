// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

export const SETTINGS_KEYS = Object.freeze({
    ALLOW_ZERO_BRIGHTNESS: 'allow-zero-brightness',
    BRIGHTNESS_CONTROL_METHOD: 'brightness-control-method',
    BUTTON_LOCATION: 'button-location',
    COLOR_CONTROL_STATUS: 'color-control-status',
    CONTRAST_CONTROL_STATUS: 'contrast-control-status',
    DDCUTIL_ADDITIONAL_ARGS: 'ddcutil-additional-args',
    DDCUTIL_BINARY_PATH: 'ddcutil-binary-path',
    DDCUTIL_QUEUE_MS: 'ddcutil-queue-ms',
    DECREASE_BRIGHTNESS_SHORTCUT: 'decrease-brightness-shortcut',
    DETECTED_MONITORS: 'detected-monitors',
    DISABLE_DISPLAY_STATE_CHECK: 'disable-display-state-check',
    HIDDEN_MONITORS: 'hidden-monitors',
    INCREASE_BRIGHTNESS_SHORTCUT: 'increase-brightness-shortcut',
    KEYBOARD_STEP_PERCENT: 'keyboard-step-percent',
    LINK_DISPLAYS: 'link-displays',
    SCROLL_STEP_PERCENT: 'scroll-step-percent',
    SHOW_COLOR_SLIDERS: 'show-color-sliders',
    SHOW_CONTRAST_SLIDER: 'show-contrast-slider',
    SHOW_INTERNAL_SLIDER: 'show-internal-slider',
    SHOW_LOG_BUTTON: 'show-log-button',
    SHOW_OSD: 'show-osd',
    SHOW_VALUE_LABEL: 'show-value-label',
    VERBOSE_DEBUGGING: 'verbose-debugging',
});

export const BRIGHTNESS_CONTROL_METHODS = Object.freeze({
    AUTOMATIC: 0,
    STANDARD: 1,
    ALTERNATIVE: 2,
});

export const BUTTON_LOCATIONS = Object.freeze({
    TOP_BAR: 0,
    QUICK_SETTINGS: 1,
});

/** Capability-check state shared by GNOME Shell and the preferences process. */
export const OPTIONAL_CONTROL_STATUS = Object.freeze({
    UNKNOWN: 'unknown',
    AVAILABLE: 'available',
    UNAVAILABLE: 'unavailable',
    NO_DISPLAYS: 'no-displays',
    CHECK_FAILED: 'check-failed',
});

export const SETTING_RANGES = Object.freeze({
    [SETTINGS_KEYS.DDCUTIL_QUEUE_MS]: Object.freeze({lower: 130, upper: 1000}),
    [SETTINGS_KEYS.KEYBOARD_STEP_PERCENT]: Object.freeze({lower: 1, upper: 20}),
    [SETTINGS_KEYS.SCROLL_STEP_PERCENT]: Object.freeze({lower: 1, upper: 20}),
});
