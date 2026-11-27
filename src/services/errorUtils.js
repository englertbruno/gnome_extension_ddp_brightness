// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

const MAX_SUMMARY_LENGTH = 120;

/**
 * The first non-empty line of an error text, shortened for notifications and
 * menu rows; empty when there is none.
 *
 * @param {string|null} text - Error text, such as ddcutil's error output.
 * @returns {string} The summary.
 */
export function summarizeErrorText(text) {
    const firstLine = text
        ?.split(/\r?\n/)
        .map(line => line.trim())
        .find(Boolean);
    if (!firstLine) {
        return '';
    }

    return firstLine.length <= MAX_SUMMARY_LENGTH
        ? firstLine
        : `${firstLine.slice(0, MAX_SUMMARY_LENGTH - 3)}...`;
}

/** Record an error in the troubleshooting log and in GNOME Shell's journal. */
export function reportError(logger, context, error) {
    logger.error(`${context}: ${error.message}`);
    logError(error, `[gnome-extension-brightness] ${context}`);
}
