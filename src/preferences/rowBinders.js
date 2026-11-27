// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {bindMonitorSwitchesRow} from './monitorSwitchesRow.js';
import {ShortcutWidget} from './shortcutWidget.js';
import {acceleratorsEqual} from './shortcutValidation.js';
import {SETTINGS_KEYS} from '../shared/settings.js';
import {approximatelyEqual} from '../shared/numberUtils.js';

const SHORTCUT_KEYS = Object.freeze([
    SETTINGS_KEYS.INCREASE_BRIGHTNESS_SHORTCUT,
    SETTINGS_KEYS.DECREASE_BRIGHTNESS_SHORTCUT,
]);

function bindStatusWarning(
    settings,
    signals,
    row,
    {subtitle = '', statusKey = null, statusMessages = null},
) {
    if (!statusKey || !statusMessages) {
        return;
    }

    const warningIcon = new Gtk.Image({
        accessible_role: Gtk.AccessibleRole.PRESENTATION,
        icon_name: 'dialog-warning-symbolic',
        valign: Gtk.Align.CENTER,
        visible: false,
    });
    warningIcon.add_css_class('warning');
    row.add_suffix(warningIcon);

    const syncStatus = () => {
        const status = settings.get_string(statusKey);
        const warningMessage = statusMessages[status] || '';
        const hasWarning = warningMessage.length > 0;
        warningIcon.visible = hasWarning;
        warningIcon.set_tooltip_text(hasWarning ? warningMessage : null);
        row.subtitle = hasWarning ? warningMessage : subtitle;
        row.set_tooltip_text(hasWarning ? warningMessage : null);
    };

    signals.connect(settings, `changed::${statusKey}`, syncStatus);
    syncStatus();
}

function bindSwitchRow(settings, signals, definition) {
    const {key, title, subtitle = ''} = definition;
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    bindStatusWarning(settings, signals, row, definition);
    return row;
}

/** A spin row for an integer or double setting; it writes only a value that differs from the stored one. */
function bindSpinRow(
    settings,
    signals,
    {key, title, subtitle = '', lower, upper, kind, stepIncrement = 1},
) {
    const isInteger = kind === 'int-spin';
    const adjustment = new Gtk.Adjustment({
        lower,
        upper,
        step_increment: stepIncrement,
        page_increment: stepIncrement,
    });

    const row = new Adw.SpinRow({
        title,
        subtitle,
        adjustment,
        numeric: true,
    });

    const readValue = () => (isInteger ? settings.get_int(key) : settings.get_double(key));
    const normalizeValue = value => (isInteger ? Math.round(value) : Number(value));
    const valuesEqual = (left, right) =>
        isInteger ? left === right : approximatelyEqual(left, right);
    const writeValue = value => {
        if (isInteger) {
            settings.set_int(key, value);
        } else {
            settings.set_double(key, value);
        }
    };

    const syncFromSettings = () => {
        const value = readValue();
        if (!valuesEqual(normalizeValue(row.value), value)) {
            row.value = value;
        }
    };

    signals.connect(row, 'notify::value', () => {
        const value = normalizeValue(row.value);
        if (!valuesEqual(readValue(), value)) {
            writeValue(value);
        }
    });

    signals.connect(settings, `changed::${key}`, syncFromSettings);
    syncFromSettings();
    return row;
}

function getShortcut(settings, key) {
    return settings.get_strv(key)[0] ?? '';
}

/**
 * Bind a shortcut editor to the first accelerator of a setting. Loading never
 * writes, so extra accelerators set outside the preferences stay until the
 * user changes the shortcut.
 */
function bindShortcutRow(settings, signals, {key, title}) {
    const row = new Adw.ActionRow({title});
    const shortcutWidget = new ShortcutWidget();

    signals.connect(shortcutWidget, 'notify::keybinding', () => {
        const value = shortcutWidget.keybinding;
        const stored = getShortcut(settings, key);
        if (value === stored) {
            return;
        }

        const duplicate =
            value !== '' &&
            SHORTCUT_KEYS.some(
                otherKey =>
                    otherKey !== key &&
                    settings.get_strv(otherKey).some(binding => acceleratorsEqual(binding, value)),
            );
        if (duplicate) {
            shortcutWidget.set_tooltip_text(
                _('Another shortcut of this extension already uses these keys'),
            );
            shortcutWidget.keybinding = stored;
            return;
        }
        shortcutWidget.set_tooltip_text(null);
        settings.set_strv(key, value ? [value] : []);
    });

    const syncFromSettings = () => {
        const value = getShortcut(settings, key);
        if (shortcutWidget.keybinding !== value) {
            shortcutWidget.keybinding = value;
        }
    };
    signals.connect(settings, `changed::${key}`, syncFromSettings);
    syncFromSettings();

    row.add_suffix(shortcutWidget);
    return row;
}

function hasValidShellArgv(text) {
    if (!text.trim()) {
        return true;
    }

    try {
        GLib.shell_parse_argv(text);
        return true;
    } catch {
        return false;
    }
}

/** Keep invalid shell argv visible for correction but never commit it. */
function bindEntryRow(settings, signals, {key, title, validation = null}) {
    const row = new Adw.EntryRow({title, show_apply_button: true});
    const showValidationState = valid => {
        if (valid) {
            row.remove_css_class('error');
            row.set_tooltip_text(null);
            return;
        }

        row.add_css_class('error');
        row.set_tooltip_text(
            _('Invalid shell quoting. Close any open quotes or remove a trailing escape.'),
        );
    };
    const validate = () => {
        const valid = validation !== 'shell-argv' || hasValidShellArgv(row.get_text());
        if (validation === 'shell-argv') {
            showValidationState(valid);
        }
        return valid;
    };

    row.set_text(settings.get_string(key));
    signals.connect(row, 'changed', () => {
        validate();
    });
    signals.connect(row, 'apply', () => {
        if (!validate()) {
            return;
        }
        const text = row.get_text();
        if (settings.get_string(key) !== text) {
            settings.set_string(key, text);
        }
    });
    signals.connect(settings, `changed::${key}`, () => {
        const next = settings.get_string(key);
        if (row.get_text() !== next) {
            row.set_text(next);
        }
    });
    validate();
    return row;
}

/** Bind an index-backed combo to its schema-constrained setting. */
function bindComboRow(settings, {key, title, subtitle = '', options = []}) {
    const row = new Adw.ComboRow({
        title,
        subtitle,
        model: Gtk.StringList.new(options),
    });

    settings.bind(key, row, 'selected', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

/** Build one declarative preference row. */
export function buildRow(settings, signals, definition) {
    switch (definition.kind) {
        case 'switch':
            return bindSwitchRow(settings, signals, definition);
        case 'int-spin':
        case 'double-spin':
            return bindSpinRow(settings, signals, definition);
        case 'entry':
            return bindEntryRow(settings, signals, definition);
        case 'shortcut':
            return bindShortcutRow(settings, signals, definition);
        case 'combo':
            return bindComboRow(settings, definition);
        case 'monitor-switches':
            return bindMonitorSwitchesRow(settings, signals, definition);
        default:
            throw new Error(`Unknown preference row kind: ${definition.kind}`);
    }
}
