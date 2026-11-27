// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/** Parse the text that `ddcutil` prints. */

/** Parse a decimal value, or a hexadecimal one written as `x01` or `0x01`. */
function parseVcpNumber(text) {
    const hex = /^0?x([0-9a-f]+)$/i.exec(text);
    return hex ? Number.parseInt(hex[1], 16) : Number.parseInt(text, 10);
}

/**
 * Index `getvcp --brief` output by VCP code. A code that the monitor answered
 * with an error (`VCP 12 ERR`) is present with null values; a code without
 * output is absent.
 *
 * @param {string} text - Output of one `getvcp --brief` command.
 * @returns {Object<string, {current: number|null, max: number|null}>}
 *     Ranges keyed by two-digit uppercase VCP code.
 */
export function parseFeatureResults(text) {
    const results = {};
    for (const line of text.split('\n')) {
        const match = /^\s*VCP\s+(?:0?x)?([0-9a-f]{1,2})\b(?:\s+\S+\s+(\d+)\s+(\d+))?/i.exec(line);
        if (match) {
            const code = match[1].toUpperCase().padStart(2, '0');
            results[code] = {
                current: match[2] === undefined ? null : Number.parseInt(match[2], 10),
                max: match[3] === undefined ? null : Number.parseInt(match[3], 10),
            };
        }
    }
    return results;
}

/**
 * Read the MCCS power mode (VCP D6) from `getvcp --brief` output.
 *
 * @param {string} text - Output of `getvcp D6 --brief`.
 * @returns {number|null} The mode, or null when the monitor did not report one.
 */
export function parsePowerMode(text) {
    const match = /VCP\s+[0-9a-f]+\s+\S+\s+(0?x[0-9a-f]+|\d+)/i.exec(text);
    return match ? parseVcpNumber(match[1]) : null;
}

/**
 * Split a `Monitor:` value, which ddcutil prints as
 * `manufacturer:model:serial` with any part possibly empty. A value without
 * colons is taken as the model. The serial is dropped so that it never
 * appears in the menu.
 */
function parseMonitorIdentity(description) {
    const parts = description.split(':').map(part => part.trim());
    if (parts.length === 1) {
        return {manufacturer: null, name: parts[0] || null};
    }
    return {manufacturer: parts[0] || null, name: parts[1] || null};
}

/**
 * List the numbered displays in `ddcutil detect --brief` output. Invalid and
 * phantom displays, and I2C buses outside a display block, are skipped.
 *
 * @param {string} text - Output of `ddcutil detect --brief`.
 * @returns {{bus: string, manufacturer: string|null, name: string|null,
 *     connector: string|null}[]}
 *     Displays in output order, one per I2C bus.
 */
export function parseDetectDisplays(text) {
    const displays = [];
    let current = null;
    const finishDisplay = () => {
        if (current?.bus && !displays.some(({bus}) => bus === current.bus)) {
            displays.push(current);
        }
        current = null;
    };

    for (const line of text.split('\n')) {
        if (/^\s*Display\s+\d+\b/i.test(line)) {
            finishDisplay();
            current = {
                bus: null,
                manufacturer: null,
                name: null,
                connector: null,
            };
            continue;
        }
        if (/^\s*(?:Invalid|Phantom)\s+display\b/i.test(line)) {
            finishDisplay();
            continue;
        }
        if (!current) {
            continue;
        }

        const [, key, value] = /^\s*([^:]+):\s*(.*?)\s*$/.exec(line) ?? [];
        if (key === 'I2C bus') {
            current.bus ??= /\/dev\/i2c-(\d+)$/.exec(value)?.[1] ?? null;
        } else if (key === 'Monitor' && current.name === null) {
            Object.assign(current, parseMonitorIdentity(value));
        } else if (key === 'DRM connector') {
            current.connector ??= value || null;
        }
    }
    finishDisplay();
    return displays;
}
