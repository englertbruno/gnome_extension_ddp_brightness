// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {reportError} from '../../services/errorUtils.js';
import {loadInstallInstructions} from './installInstructions.js';
import InstallDdcutilDialog from './installDdcutilDialog.js';
import LogDialog from './logDialog.js';

/** Opens the log and ddcutil installation dialogs, reusing each once created. */
export class TroubleshootingDialogManager {
    #logger;
    #logDialog = null;
    #installDialog = null;
    #installLoadCancellable = null;

    constructor({logger}) {
        this.#logger = logger;
    }

    async openInstallInstructions() {
        if (this.#installDialog) {
            this.#openInstallDialog();
            return;
        }
        if (this.#installLoadCancellable) {
            return;
        }

        const cancellable = new Gio.Cancellable();
        this.#installLoadCancellable = cancellable;
        let instructionsText;
        try {
            instructionsText = await loadInstallInstructions(cancellable);
        } catch (error) {
            if (!cancellable.is_cancelled()) {
                this.#installLoadCancellable = null;
                this.#reportError('could not load install instructions', error);
            }
            return;
        }
        if (cancellable.is_cancelled()) {
            return;
        }
        this.#installLoadCancellable = null;

        this.#installDialog = new InstallDdcutilDialog({instructionsText});
        this.#openInstallDialog();
    }

    openLog() {
        if (!this.#logDialog) {
            this.#logDialog = new LogDialog({logger: this.#logger});
        }

        // The dialog is kept after closing, so refresh entries before reopening.
        this.#logDialog.refresh();
        if (!this.#logDialog.open()) {
            this.#logDialog.destroy();
            this.#logDialog = null;
            this.#reportModalFailure('could not open log dialog');
        }
    }

    destroy() {
        if (this.#installLoadCancellable) {
            this.#installLoadCancellable.cancel();
            this.#installLoadCancellable = null;
        }
        if (this.#logDialog) {
            this.#logDialog.destroy();
            this.#logDialog = null;
        }
        if (this.#installDialog) {
            this.#installDialog.destroy();
            this.#installDialog = null;
        }
    }

    #openInstallDialog() {
        if (!this.#installDialog.open()) {
            this.#installDialog.destroy();
            this.#installDialog = null;
            this.#reportModalFailure('could not open install dialog');
        }
    }

    #reportModalFailure(context) {
        this.#reportError(context, new Error('GNOME Shell could not acquire a modal input grab'));
    }

    #reportError(context, error) {
        reportError(this.#logger, context, error);
        Main.notifyError(
            /* Translators: The title of the extension's notifications, not the extension's name;
               translate it. */
            _('Adjust Display Brightness'),
            _(
                /* Translators: Keep the command in quotes unchanged. */
                'An extension action failed. Check "journalctl /usr/bin/gnome-shell".',
            ),
        );
    }
}
