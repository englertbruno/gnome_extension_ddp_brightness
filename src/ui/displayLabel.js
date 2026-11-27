// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {DISPLAY_KIND} from '../services/display/display.js';

/**
 * Brands for common EDID manufacturer codes (PNP IDs). Codes not listed here
 * are shown as reported, so the table only needs the vendors users recognize
 * poorly by code, such as `GSM` for LG.
 */
const BRANDS = new Map([
    ['ACI', 'ASUS'],
    ['ACR', 'Acer'],
    ['AOC', 'AOC'],
    ['APP', 'Apple'],
    ['AUS', 'ASUS'],
    ['BNQ', 'BenQ'],
    ['DEL', 'Dell'],
    ['ENC', 'EIZO'],
    ['GBT', 'Gigabyte'],
    ['GSM', 'LG'],
    ['HPN', 'HP'],
    ['HWP', 'HP'],
    ['IVM', 'iiyama'],
    ['LEN', 'Lenovo'],
    ['MSI', 'MSI'],
    ['NEC', 'NEC'],
    ['PHL', 'Philips'],
    ['SAM', 'Samsung'],
    ['SNY', 'Sony'],
    ['VSC', 'ViewSonic'],
]);

/** A DRM connector without its card: `card1-DP-1` becomes `DP-1` and `card1-HDMI-A-1` becomes `HDMI-1`. */
function shortenConnector(connector) {
    return connector.replace(/^card\d+-/, '').replace(/^HDMI-A-/, 'HDMI-');
}

/**
 * Where the display is connected: its DRM connector, without the card unless
 * another of `displays` has the same connector on another card. ddcutil omits
 * the connector on some drivers, so the I2C bus, also unique, stands in.
 */
function getLocation(display, displays) {
    if (!display.connector) {
        /* Translators: Where a monitor is connected when its connector is unknown; %s is the number
           of its I2C bus. Keep “I2C”. */
        return _('I2C bus %s').format(display.id);
    }
    const location = shortenConnector(display.connector);
    const shared = displays.some(
        other =>
            other.connector &&
            other.connector !== display.connector &&
            shortenConnector(other.connector) === location,
    );
    return shared ? display.connector : location;
}

/**
 * Name a display for the menu and the OSD, and for screen readers. The
 * location makes every label unique among `displays`. Monitor serials are
 * never used; ddcutil's serial field is dropped when parsing.
 *
 * @param {import('../services/display/display.js').DisplayInfo} display - Display to label.
 * @param {import('../services/display/display.js').DisplayInfo[]} displays - The displays it is shown among.
 * @returns {{label: string, accessibleLabel: string}} Brand and location such as
 *     `Dell · DP-1`, and the model name with its location for screen readers.
 */
export function getDisplayLabels(display, displays) {
    if (display.kind === DISPLAY_KIND.INTERNAL) {
        /* Translators: The name of a laptop's screen or another built-in display, shown above its
           controls and in the on-screen feedback. Screen readers also read it as %s in
           “Brightness for %s”. */
        const name = _('Built-in display');
        return {label: name, accessibleLabel: name};
    }

    const vendor = display.manufacturer;
    const product = display.name;
    const location = getLocation(display, displays);
    const brand = vendor ? (BRANDS.get(vendor) ?? vendor) : null;
    const model = product?.replace(/\s+/g, ' ') ?? brand;
    let label = location;
    let accessibleLabel = location;
    if (brand) {
        /* Translators: A display's brand and where it is connected, joined by a middle dot, such
           as “Dell · DP-1”. */
        label = _('%1$s · %2$s').format(brand, location);
    }
    if (model) {
        /* Translators: A monitor name followed by where it is connected. */
        accessibleLabel = _('%1$s (%2$s)').format(model, location);
    }
    return {label, accessibleLabel};
}
