// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview External monitors over DDC/CI: every ddcutil command the
 * extension runs, for the scans that find displays and read their features
 * and for the debounced feature writes.
 *
 * Every ddcutil command, whether it scans or writes, waits for the previous
 * one to exit: many monitors and GPU I2C drivers return errors or hang under
 * concurrent DDC/CI traffic.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import {BRIGHTNESS_CONTROL_METHODS, SETTINGS_KEYS} from '../../shared/settings.js';
import {
    DISPLAY_FEATURES,
    DISPLAY_KIND,
    DISPLAY_QUERY_STATUS,
    hasReadableFeatureRange,
} from '../display/display.js';
import {parseDetectDisplays, parseFeatureResults, parsePowerMode} from './ddcParser.js';

/** A ddcutil process that has not exited after this long is killed. */
const PROCESS_TIMEOUT_MS = 30000;

/** MCCS VCP code of each feature. */
const FEATURE_VCP_CODES = Object.freeze({
    [DISPLAY_FEATURES.BRIGHTNESS]: '10',
    [DISPLAY_FEATURES.CONTRAST]: '12',
    [DISPLAY_FEATURES.RED]: '16',
    [DISPLAY_FEATURES.GREEN]: '18',
    [DISPLAY_FEATURES.BLUE]: '1A',
});

/** Backlight level, which some monitors expose instead of brightness. */
const ALTERNATIVE_BRIGHTNESS_VCP = '6B';
const POWER_MODE_VCP = 'D6';
/** MCCS power modes other than on (1) and reserved values; features read unreliably in them. */
const INACTIVE_POWER_MODES = new Set([2, 3, 4, 5]);

/** Brightness VCP codes to try, in order, for the configured control method. */
function getBrightnessVcpCodes(settings) {
    switch (settings.get_int(SETTINGS_KEYS.BRIGHTNESS_CONTROL_METHOD)) {
        case BRIGHTNESS_CONTROL_METHODS.STANDARD:
            return [FEATURE_VCP_CODES[DISPLAY_FEATURES.BRIGHTNESS]];
        case BRIGHTNESS_CONTROL_METHODS.ALTERNATIVE:
            return [ALTERNATIVE_BRIGHTNESS_VCP];
        default:
            return [FEATURE_VCP_CODES[DISPLAY_FEATURES.BRIGHTNESS], ALTERNATIVE_BRIGHTNESS_VCP];
    }
}

/**
 * The extra ddcutil options from the settings, split the way a shell would
 * split them; no shell runs.
 *
 * @throws {Error} When the options have unbalanced quoting.
 */
function parseExtraOptions(settings) {
    const options = settings.get_string(SETTINGS_KEYS.DDCUTIL_ADDITIONAL_ARGS).trim();
    if (!options) {
        return [];
    }

    try {
        return GLib.shell_parse_argv(options)[1];
    } catch (error) {
        throw new Error(`Invalid ddcutil additional arguments: ${error.message}`, {cause: error});
    }
}

/**
 * @typedef {object} ProcessResult
 * @property {boolean} ok - ddcutil exited with status zero, in time.
 * @property {string} stdout - Trimmed standard output.
 * @property {string} stderr - Trimmed standard error.
 * @property {number|null} exitStatus - Exit status, or null if ddcutil did not exit normally.
 * @property {boolean} timedOut - ddcutil was killed after `PROCESS_TIMEOUT_MS`.
 * @property {GLib.Error|null} error - Spawn or communication failure.
 */

/**
 * Explain why a command did not succeed, for logs and notifications.
 *
 * @param {ProcessResult} result - A result whose `ok` is false.
 * @returns {string} One diagnostic, preferring ddcutil's own error output.
 */
function describeProcessFailure(result) {
    if (result.timedOut) {
        return `timed out after ${PROCESS_TIMEOUT_MS / 1000} s`;
    }
    if (result.error) {
        return result.error.message;
    }
    if (result.stderr || result.stdout) {
        return result.stderr || result.stdout;
    }
    return result.exitStatus === null
        ? 'terminated by a signal'
        : `exit status ${result.exitStatus}`;
}

/** Emits `write-failed` with a diagnostic when a queued write fails. */
export const DdcClient = GObject.registerClass(
    {
        Signals: {
            'write-failed': {param_types: [GObject.TYPE_STRING]},
        },
    },
    class DdcClient extends GObject.Object {
        #settings;
        #logger;
        /** Settles when the most recently queued command has exited. */
        #commandTail = Promise.resolve();
        /** Brightness VCP code that the last scan found for each I2C bus; empty after a monitor change. */
        #brightnessVcps = new Map();
        /** Newest value per display feature, keyed by `bus:featureId`. */
        #pendingWrites = new Map();
        #writeTimeoutId = 0;
        #writesDue = false;
        #writing = false;
        #writeCancellable = new Gio.Cancellable();
        /** The ddcutil process that is running, and the timeout that kills it. */
        #process = null;
        #processTimeoutId = 0;

        /**
         * @param {object} params - Dependencies.
         * @param {Gio.Settings} params.settings - Extension settings, read for every command.
         * @param {import('../log.js').Logger} params.logger - Troubleshooting log.
         */
        constructor({settings, logger}) {
            super();
            this.#settings = settings;
            this.#logger = logger;
        }

        /**
         * Kill the running command and drop queued writes. Scans are cancelled
         * by their caller, so that they start no further command.
         */
        destroy() {
            if (this.#writeTimeoutId) {
                GLib.Source.remove(this.#writeTimeoutId);
                this.#writeTimeoutId = 0;
            }
            if (this.#processTimeoutId) {
                GLib.Source.remove(this.#processTimeoutId);
                this.#processTimeoutId = 0;
            }
            this.#pendingWrites.clear();
            this.#writeCancellable.cancel();
            if (this.#process) {
                this.#process.force_exit();
                this.#process = null;
            }
        }

        /**
         * Write nothing until the next scan: after a monitor change, a bus can
         * belong to another monitor. Drops queued writes and kills a running one.
         */
        forgetDisplays() {
            this.#brightnessVcps = new Map();
            this.#pendingWrites.clear();
            this.#writeCancellable.cancel();
            this.#writeCancellable = new Gio.Cancellable();
        }

        /**
         * Detect external displays and read brightness and the requested
         * features, one display after another. Remembers the brightness VCP
         * code that worked for each display, for later writes.
         *
         * @param {string[]} featureIds - DISPLAY_FEATURES values to read.
         * @param {Gio.Cancellable} cancellable - Stops the scan, killing its running command.
         * @returns {Promise<import('../display/display.js').DisplayQueryResult>} Scanned displays.
         * @throws {GLib.Error} Gio.IOErrorEnum.CANCELLED after cancellation.
         */
        async getDisplays(featureIds, cancellable) {
            const detect = await this.#run(['detect', '--brief'], cancellable);
            // Some ddcutil versions exit non-zero while still listing usable displays.
            const detected = parseDetectDisplays(detect.stdout);
            if (!detect.ok && detected.length === 0) {
                const missingBinary = detect.error?.matches(
                    GLib.spawn_error_quark(),
                    GLib.SpawnError.NOENT,
                );
                this.#brightnessVcps = new Map();
                return {
                    displays: [],
                    detectStatus: missingBinary
                        ? DISPLAY_QUERY_STATUS.MISSING_BINARY
                        : DISPLAY_QUERY_STATUS.FAILED,
                    detectErrorText: describeProcessFailure(detect),
                };
            }

            const brightnessCodes = getBrightnessVcpCodes(this.#settings);
            const optionalFeatureIds = featureIds.filter(id => id !== DISPLAY_FEATURES.BRIGHTNESS);
            const checkPower = !this.#settings.get_boolean(
                SETTINGS_KEYS.DISABLE_DISPLAY_STATE_CHECK,
            );
            const brightnessVcps = new Map();
            const displays = [];
            for (const {bus, manufacturer, name, connector} of detected) {
                if (checkPower && (await this.#isDisplayAsleep(bus, cancellable))) {
                    this.#logger.info(`skip display on bus ${bus}: monitor is asleep`);
                    continue;
                }

                const read = await this.#readDisplayFeatures(
                    bus,
                    brightnessCodes,
                    optionalFeatureIds,
                    cancellable,
                );
                if (!read) {
                    this.#logger.warn(`skip display on bus ${bus}: brightness is unreadable`);
                    continue;
                }

                brightnessVcps.set(bus, read.brightnessVcp);
                displays.push({
                    id: bus,
                    kind: DISPLAY_KIND.EXTERNAL,
                    manufacturer,
                    name,
                    connector,
                    features: read.features,
                });
            }

            this.#brightnessVcps = brightnessVcps;
            return {
                displays,
                detectStatus: DISPLAY_QUERY_STATUS.OK,
                detectErrorText: null,
            };
        }

        async #isDisplayAsleep(bus, cancellable) {
            const result = await this.#run(
                ['getvcp', POWER_MODE_VCP, '--bus', bus, '--brief'],
                cancellable,
            );
            return INACTIVE_POWER_MODES.has(parsePowerMode(result.stdout));
        }

        /**
         * Read brightness and the optional features of one display. The
         * primary brightness code and the optional features share one
         * command; the alternative brightness code is only tried when that
         * finds no brightness.
         *
         * @returns {Promise<{features: object, brightnessVcp: string}|null>}
         *     Null when the display has no readable brightness.
         */
        async #readDisplayFeatures(bus, brightnessCodes, optionalFeatureIds, cancellable) {
            const [primaryCode, ...fallbackCodes] = brightnessCodes;
            const optionalCodes = optionalFeatureIds.map(id => FEATURE_VCP_CODES[id]);
            const batch = await this.#run(
                ['getvcp', primaryCode, ...optionalCodes, '--bus', bus, '--brief'],
                cancellable,
            );
            const ranges = parseFeatureResults(batch.stdout);

            let brightnessVcp = primaryCode;
            let brightness = ranges[primaryCode];
            // After a timeout the monitor is unlikely to answer another query quickly.
            if (!hasReadableFeatureRange(brightness) && !batch.timedOut) {
                for (const code of fallbackCodes) {
                    const result = await this.#run(
                        ['getvcp', code, '--bus', bus, '--brief'],
                        cancellable,
                    );
                    const range = parseFeatureResults(result.stdout)[code];
                    if (hasReadableFeatureRange(range)) {
                        brightness = range;
                        brightnessVcp = code;
                        break;
                    }
                }
            }
            if (!hasReadableFeatureRange(brightness)) {
                return null;
            }

            const features = {[DISPLAY_FEATURES.BRIGHTNESS]: brightness};
            optionalFeatureIds.forEach((featureId, index) => {
                if (Object.hasOwn(ranges, optionalCodes[index])) {
                    features[featureId] = ranges[optionalCodes[index]];
                }
            });
            return {features, brightnessVcp};
        }

        /**
         * Queue a feature write, unless the last scan did not report the bus.
         * Writes start once the configured delay has passed since the latest
         * call, and only the newest value of each display feature is sent, so
         * dragging a slider does not flood the bus.
         *
         * @param {string} bus - I2C bus of the display.
         * @param {string} featureId - A DISPLAY_FEATURES value.
         * @param {number} value - Value in the feature's range.
         */
        setDisplayFeature(bus, featureId, value) {
            if (!this.#brightnessVcps.has(bus)) {
                return;
            }
            this.#pendingWrites.set(`${bus}:${featureId}`, {
                bus,
                featureId,
                value,
            });
            this.#writesDue = false;
            if (this.#writeTimeoutId) {
                GLib.Source.remove(this.#writeTimeoutId);
            }
            this.#writeTimeoutId = GLib.timeout_add(
                GLib.PRIORITY_DEFAULT,
                Math.round(this.#settings.get_double(SETTINGS_KEYS.DDCUTIL_QUEUE_MS)),
                () => {
                    this.#writeTimeoutId = 0;
                    this.#writesDue = true;
                    this.#drainWrites();
                    return GLib.SOURCE_REMOVE;
                },
            );
        }

        async #drainWrites() {
            if (this.#writing) {
                return;
            }
            this.#writing = true;
            const cancellable = this.#writeCancellable;

            // A new value during a write restarts the delay; the loop stops
            // until it expires and this method runs again.
            while (this.#writesDue && this.#pendingWrites.size > 0) {
                const [key, write] = this.#pendingWrites.entries().next().value;
                this.#pendingWrites.delete(key);
                if (!this.#brightnessVcps.has(write.bus)) {
                    continue;
                }

                let failure = null;
                try {
                    const result = await this.#run(this.#buildSetVcpArgs(write), cancellable);
                    if (!result.ok) {
                        failure = describeProcessFailure(result);
                    }
                } catch (error) {
                    if (cancellable.is_cancelled()) {
                        break;
                    }
                    failure = error.message;
                }

                if (failure) {
                    this.#logger.warn(
                        `write ${write.featureId}=${write.value} on bus ${write.bus} failed: ${failure}`,
                    );
                    // A newer value would most likely fail the same way; the
                    // menu rescans after the failure instead.
                    this.#pendingWrites.delete(key);
                    this.emit('write-failed', failure);
                }
            }
            this.#writing = false;
        }

        #buildSetVcpArgs({bus, featureId, value}) {
            const vcp =
                featureId === DISPLAY_FEATURES.BRIGHTNESS
                    ? this.#brightnessVcps.get(bus)
                    : FEATURE_VCP_CODES[featureId];
            return ['setvcp', vcp, String(value), '--bus', bus];
        }

        /**
         * Run one ddcutil command once every earlier command has exited.
         *
         * @param {string[]} commandArgs - Arguments after the binary and extra options.
         * @param {Gio.Cancellable} cancellable - Skips or kills the command.
         * @returns {Promise<ProcessResult>} Command result.
         * @throws {GLib.Error} Gio.IOErrorEnum.CANCELLED after cancellation.
         * @throws {Error} When the extra options cannot be parsed.
         */
        async #run(commandArgs, cancellable) {
            const ddcutil =
                this.#settings.get_string(SETTINGS_KEYS.DDCUTIL_BINARY_PATH).trim() || 'ddcutil';
            const args = [...parseExtraOptions(this.#settings), ...commandArgs];
            // #runProcess() never rejects, so one command cannot block the rest.
            const command = this.#commandTail.then(() =>
                this.#runProcess(ddcutil, args, cancellable),
            );
            this.#commandTail = command;
            const result = await command;
            if (cancellable.is_cancelled()) {
                throw new GLib.Error(
                    Gio.IOErrorEnum,
                    Gio.IOErrorEnum.CANCELLED,
                    'ddcutil command was cancelled',
                );
            }

            if (this.#settings.get_boolean(SETTINGS_KEYS.VERBOSE_DEBUGGING)) {
                const output = result.ok ? result.stdout : describeProcessFailure(result);
                this.#logger.debug(`${[ddcutil, ...args].join(' ')}: ${output}`);
            }
            return result;
        }

        /**
         * Start ddcutil and collect its output. The promise always resolves,
         * and only after Gio has reaped the process, so the next command never
         * runs beside it. The timeout and cancellation kill the process rather
         * than abandon it.
         *
         * @param {string} ddcutil - The program: the ddcutil-binary-path setting, or ddcutil.
         * @param {string[]} args - Its extra options and the command.
         * @param {Gio.Cancellable} cancellable - Skips or kills the command.
         * @returns {Promise<ProcessResult>} Output and exit details.
         */
        #runProcess(ddcutil, args, cancellable) {
            const result = {
                ok: false,
                stdout: '',
                stderr: '',
                exitStatus: null,
                timedOut: false,
                error: null,
            };
            if (cancellable.is_cancelled()) {
                return Promise.resolve(result);
            }

            let process;
            try {
                process = Gio.Subprocess.new(
                    [ddcutil, ...args],
                    Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
                );
            } catch (error) {
                return Promise.resolve({...result, error});
            }
            this.#process = process;
            if (this.#processTimeoutId) {
                GLib.Source.remove(this.#processTimeoutId);
            }
            this.#processTimeoutId = GLib.timeout_add(
                GLib.PRIORITY_DEFAULT,
                PROCESS_TIMEOUT_MS,
                () => {
                    this.#processTimeoutId = 0;
                    result.timedOut = true;
                    process.force_exit();
                    return GLib.SOURCE_REMOVE;
                },
            );
            const cancelledId = cancellable.connect(() => process.force_exit());

            return new Promise(resolve => {
                const finish = () => {
                    if (this.#processTimeoutId) {
                        GLib.Source.remove(this.#processTimeoutId);
                        this.#processTimeoutId = 0;
                    }
                    this.#process = null;
                    cancellable.disconnect(cancelledId);
                    if (process.get_if_exited()) {
                        result.exitStatus = process.get_exit_status();
                    }
                    result.ok = result.exitStatus === 0 && !result.error && !result.timedOut;
                    resolve(result);
                };
                // Without a cancellable, communication completes only after
                // both pipes close and Gio has reaped the process. Bytes that
                // are not UTF-8, as in some monitor names, decode to U+FFFD.
                process.communicate_async(null, null, (_process, asyncResult) => {
                    try {
                        const [, stdout, stderr] = process.communicate_finish(asyncResult);
                        const decoder = new TextDecoder();
                        result.stdout = decoder.decode(stdout.get_data()).trim();
                        result.stderr = decoder.decode(stderr.get_data()).trim();
                    } catch (error) {
                        result.error = error;
                        // A pipe can fail while ddcutil still runs.
                        process.force_exit();
                        process.wait_async(null, () => finish());
                        return;
                    }
                    finish();
                });
            });
        }
    },
);
