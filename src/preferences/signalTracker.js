// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/** Own a group of signal connections with one explicit teardown point. */
export class SignalTracker {
    #connections = [];

    connect(emitter, signal, callback) {
        const signalId = emitter.connect(signal, callback);
        this.#connections.push({emitter, signalId});
        return signalId;
    }

    /** Disconnect one tracked connection before the others. */
    disconnect(emitter, signalId) {
        emitter.disconnect(signalId);
        this.#connections = this.#connections.filter(
            connection => connection.emitter !== emitter || connection.signalId !== signalId,
        );
    }

    disconnectAll() {
        for (let index = this.#connections.length - 1; index >= 0; index -= 1) {
            const {emitter, signalId} = this.#connections[index];
            emitter.disconnect(signalId);
        }
        this.#connections.length = 0;
    }
}
