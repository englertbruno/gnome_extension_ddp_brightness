// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

const OS_RELEASE_PATHS = Object.freeze(['/etc/os-release', '/usr/lib/os-release']);
const OS_RELEASE_KEYS = new Set(['ID', 'ID_LIKE', 'PRETTY_NAME', 'NAME']);

const DISTRO_PACKAGE_COMMANDS = Object.freeze({
    ubuntu: 'sudo apt install ddcutil',
    debian: 'sudo apt install ddcutil',
    linuxmint: 'sudo apt install ddcutil',
    pop: 'sudo apt install ddcutil',
    elementary: 'sudo apt install ddcutil',
    fedora: 'sudo dnf install ddcutil',
    rhel: 'sudo dnf install ddcutil',
    centos: 'sudo dnf install ddcutil',
    arch: 'sudo pacman -S ddcutil',
    manjaro: 'sudo pacman -S ddcutil',
    endeavouros: 'sudo pacman -S ddcutil',
    opensuse: 'sudo zypper install ddcutil',
    'opensuse-leap': 'sudo zypper install ddcutil',
    'opensuse-tumbleweed': 'sudo zypper install ddcutil',
});

function loadFileContents(file, cancellable) {
    return new Promise((resolve, reject) => {
        file.load_contents_async(cancellable, (source, result) => {
            try {
                const [, contents] = source.load_contents_finish(result);
                resolve(new TextDecoder().decode(contents));
            } catch (error) {
                reject(error);
            }
        });
    });
}

/** Unquote an os-release value, which uses shell quoting. */
function parseOsReleaseValue(value) {
    try {
        return GLib.shell_parse_argv(value)[1].join(' ');
    } catch {
        return value.trim();
    }
}

/** Parse the os-release fields that select distro-specific instructions. */
function parseOsRelease(contents) {
    const osRelease = {};
    for (const line of contents.split('\n')) {
        const separatorIndex = line.indexOf('=');
        const key = line.slice(0, separatorIndex).trim();
        const value = line.slice(separatorIndex + 1).trim();
        if (separatorIndex > 0 && OS_RELEASE_KEYS.has(key) && value) {
            osRelease[key] = parseOsReleaseValue(value);
        }
    }
    return osRelease;
}

async function readHostOsRelease(cancellable) {
    for (const path of OS_RELEASE_PATHS) {
        try {
            const contents = await loadFileContents(Gio.File.new_for_path(path), cancellable);
            return parseOsRelease(contents);
        } catch (error) {
            if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)) {
                throw error;
            }
        }
    }
    return {};
}

function getDistroIds(osRelease) {
    const ids = [osRelease.ID, ...(osRelease.ID_LIKE ?? '').split(/\s+/)]
        .filter(Boolean)
        .map(id => id.toLowerCase());
    return [...new Set(ids)];
}

function getPackageCommandForIds(ids) {
    for (const id of ids) {
        if (id === 'nixos') {
            return _(
                /* Translators: Keep pkgs.ddcutil, environment.systemPackages and the command after
                   “run:” unchanged. */
                'Add pkgs.ddcutil to environment.systemPackages, then run: sudo nixos-rebuild switch',
            );
        }
        if (DISTRO_PACKAGE_COMMANDS[id]) {
            return DISTRO_PACKAGE_COMMANDS[id];
        }
    }
    return _(
        /* Translators: Keep ddcutil and the names of the package managers. */
        'Install ddcutil with your distro package manager (apt, dnf, pacman, zypper, …).',
    );
}

function buildNixosSteps() {
    return [
        /* Translators: Keep the setting and the file name unchanged. */
        _('Set hardware.i2c.enable = true in configuration.nix.'),
        /* Translators: Keep "i2c", extraGroups and the file name unchanged. */
        _('Add "i2c" to your user\'s extraGroups in configuration.nix.'),
        /* Translators: Keep the command unchanged. */
        _('Run: sudo nixos-rebuild switch'),
    ];
}

function buildGenericPermissionSteps() {
    return [
        _('Recent distro packages normally install the required udev rules.'),
        /* Translators: Keep “i2c-dev”, the name of a kernel module. */
        _('If diagnostics report that i2c-dev is unavailable:'),
        'sudo modprobe i2c-dev',
        'echo i2c-dev | sudo tee /etc/modules-load.d/i2c-dev.conf',
        _(
            /* Translators: Keep “i2c”, the name of a user group, and “ddcutil”, the name of a
               program. */
            'If your distro uses the i2c group and ddcutil reports a permission error:',
        ),
        'sudo usermod -aG i2c "$USER"',
        _('Then log out and back in.'),
    ];
}

/**
 * Write installation and troubleshooting steps for a distribution as
 * copyable text.
 *
 * @param {object} osRelease - Fields parsed from os-release.
 * @returns {string} Numbered setup instructions.
 */
function formatInstallInstructions(osRelease) {
    const distroIds = getDistroIds(osRelease);
    const nixos = distroIds.includes('nixos');
    return [
        /* Translators: %s is the name of the Linux distribution. */
        _('Detected distro: %s').format(
            /* Translators: Shown as the distribution when it has no name. */
            osRelease.PRETTY_NAME ?? osRelease.NAME ?? _('Unknown'),
        ),
        '',
        _('1) Install ddcutil'),
        getPackageCommandForIds(distroIds),
        '',
        _('2) Verify display access'),
        'ddcutil detect',
        'ddcutil environment',
        _('Run the second command only if detection fails.'),
        '',
        _('3) Apply only the fixes indicated by the diagnostics'),
        ...(nixos ? buildNixosSteps() : buildGenericPermissionSteps()),
        '',
        nixos
            ? _('Log out and back in, or reboot, if display access is still blocked.')
            : _(
                  /* Translators: Keep the address unchanged. */
                  'For distro-specific help: https://www.ddcutil.com/i2c_permissions/',
              ),
    ].join('\n');
}

/**
 * Read the host's os-release file and write instructions for it.
 *
 * @param {Gio.Cancellable} cancellable - Cancels reading the file.
 * @returns {Promise<string>} Numbered setup instructions for the host's distribution.
 */
export async function loadInstallInstructions(cancellable) {
    return formatInstallInstructions(await readHostOsRelease(cancellable));
}
