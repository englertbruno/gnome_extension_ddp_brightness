// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Defer menu rebuilds until the menu is closed and the current
 * input event has finished. Rebuilding destroys the rows, and a slider must not
 * be destroyed while it is still emitting the value change that caused it.
 * The link toggle alone rebuilds an open menu: its row outlives the rebuild.
 */

import GLib from 'gi://GLib';

export const MENU_ACTIONS = Object.freeze({
    RENDER_CACHE: 'render-cache',
    RESCAN: 'rescan',
});

export class MenuActionScheduler {
    #menu;
    #onRenderCache;
    #onRescan;
    #pendingAction = null;
    #pendingActionIdle = 0;
    #activationActionIdle = 0;

    /**
     * @param {object} params - Dependencies.
     * @param {object} params.menu - The PopupMenu being rebuilt.
     * @param {() => void} params.onRenderCache - Rebuilds rows from cached displays.
     * @param {() => void} params.onRescan - Starts a new display scan.
     */
    constructor({menu, onRenderCache, onRescan}) {
        this.#menu = menu;
        this.#onRenderCache = onRenderCache;
        this.#onRescan = onRescan;
        menu.connectObject('menu-closed', () => this.#queuePendingAction(), this);
    }

    /** Run `action` once the menu is closed; a rescan replaces a pending render. */
    request(action) {
        if (action === MENU_ACTIONS.RESCAN || this.#pendingAction === null) {
            this.#pendingAction = action;
        }
        if (!this.#menu.isOpen) {
            this.#queuePendingAction();
        }
    }

    /**
     * Rebuild the rows now, although the menu may be open. A render that
     * waits for the menu to close is done with this one; a rescan keeps
     * waiting.
     */
    renderNow() {
        if (this.#pendingAction === MENU_ACTIONS.RENDER_CACHE) {
            this.#pendingAction = null;
            if (this.#pendingActionIdle) {
                GLib.Source.remove(this.#pendingActionIdle);
                this.#pendingActionIdle = 0;
            }
        }
        this.#onRenderCache();
    }

    /**
     * Run `action` on the idle turn after a menu item's activation. The menu
     * closes after the activation handler returns; waiting lets it release
     * its input grab before a dialog takes one.
     */
    runAfterActivation(action) {
        if (this.#activationActionIdle) {
            GLib.Source.remove(this.#activationActionIdle);
        }
        this.#activationActionIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.#activationActionIdle = 0;
            action();
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this.#pendingActionIdle) {
            GLib.Source.remove(this.#pendingActionIdle);
            this.#pendingActionIdle = 0;
        }
        if (this.#activationActionIdle) {
            GLib.Source.remove(this.#activationActionIdle);
            this.#activationActionIdle = 0;
        }
        this.#menu.disconnectObject(this);
        this.#menu = null;
    }

    #queuePendingAction() {
        if (this.#pendingAction === null) {
            return;
        }

        if (this.#pendingActionIdle) {
            GLib.Source.remove(this.#pendingActionIdle);
        }
        this.#pendingActionIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this.#pendingActionIdle = 0;
            // The menu may have been reopened before this idle turn.
            if (this.#menu.isOpen) {
                return GLib.SOURCE_REMOVE;
            }

            const action = this.#pendingAction;
            this.#pendingAction = null;
            if (action === MENU_ACTIONS.RESCAN) {
                this.#onRescan();
            } else {
                this.#onRenderCache();
            }
            return GLib.SOURCE_REMOVE;
        });
    }
}
