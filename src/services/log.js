// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';

const MAX_ENTRIES = 100;

/**
 * In-memory troubleshooting log shown in the log dialog. It keeps the newest
 * 100 entries and emits `changed` after every update.
 */
export const Logger = GObject.registerClass(
    {
        Signals: {changed: {}},
    },
    class Logger extends GObject.Object {
        #entries = [];

        debug(message) {
            this.#add('debug', message);
        }

        info(message) {
            this.#add('info', message);
        }

        warn(message) {
            this.#add('warn', message);
        }

        error(message) {
            this.#add('error', message);
        }

        clear() {
            this.#entries = [];
            this.emit('changed');
        }

        formatRecent() {
            return this.#entries
                .map(({timestamp, level, message}) => `${timestamp} [${level}] ${message}`)
                .join('\n');
        }

        #add(level, message) {
            this.#entries.push({
                timestamp: new Date().toISOString(),
                level,
                message,
            });
            if (this.#entries.length > MAX_ENTRIES) {
                this.#entries.shift();
            }
            this.emit('changed');
        }
    },
);
