// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Adw from 'gi://Adw';
import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

/**
 * Bind an expander row with one switch per detected monitor; turning a switch
 * off adds the monitor's key to the hidden list. Shell writes the detected
 * monitors, and a switch adds or removes only its own key, so keys of
 * monitors that are not detected right now stay.
 *
 * @param {Gio.Settings} settings - Extension settings.
 * @param {SignalTracker} signals - Connections released when the window closes.
 * @param {PreferenceRowDefinition} definition - A monitor-switches row.
 * @returns {Adw.ExpanderRow} The bound row.
 */
export function bindMonitorSwitchesRow(
    settings,
    signals,
    {key: hiddenMonitorsKey, detectedMonitorsKey, title, subtitle = ''},
) {
    const expander = new Adw.ExpanderRow({title, subtitle});

    // Rows of the latest rebuild: all nested rows, and the monitor switches
    // with the handler IDs that are disconnected before the next rebuild.
    let nestedRows = [];
    let monitorSwitches = [];

    const setMonitorHidden = (monitorKey, hidden) => {
        const hiddenKeys = settings.get_strv(hiddenMonitorsKey);
        if (hiddenKeys.includes(monitorKey) === hidden) {
            return;
        }
        settings.set_strv(
            hiddenMonitorsKey,
            hidden
                ? [...hiddenKeys, monitorKey]
                : hiddenKeys.filter(hiddenKey => hiddenKey !== monitorKey),
        );
    };

    const syncSwitches = () => {
        const hiddenKeys = settings.get_strv(hiddenMonitorsKey);
        for (const {monitorKey, row} of monitorSwitches) {
            row.active = !hiddenKeys.includes(monitorKey);
        }
    };

    const rebuildRows = () => {
        for (const {row, signalId} of monitorSwitches) {
            signals.disconnect(row, signalId);
        }
        for (const row of nestedRows) {
            expander.remove(row);
        }

        const monitors = settings.get_value(detectedMonitorsKey).deep_unpack();
        monitorSwitches = monitors.map(([monitorKey, label]) => {
            const row = new Adw.SwitchRow({title: label, use_markup: false});
            const signalId = signals.connect(row, 'notify::active', () =>
                setMonitorHidden(monitorKey, !row.active),
            );
            return {monitorKey, row, signalId};
        });
        nestedRows = monitorSwitches.map(({row}) => row);
        if (nestedRows.length === 0) {
            nestedRows.push(
                new Adw.ActionRow({
                    title: _('No monitors detected yet'),
                    subtitle: _('External monitors appear here after the extension detects them'),
                    activatable: false,
                }),
            );
        }
        for (const row of nestedRows) {
            expander.add_row(row);
        }
        syncSwitches();
    };

    signals.connect(settings, `changed::${detectedMonitorsKey}`, rebuildRows);
    signals.connect(settings, `changed::${hiddenMonitorsKey}`, syncSwitches);
    rebuildRows();
    return expander;
}
