// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * @fileoverview Icons shipped with the extension. Their file names end in
 * `-symbolic.svg`, so Shell recolours them like themed symbolic icons.
 */

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const BRIGHTNESS_ICON_URI = GLib.Uri.resolve_relative(
    import.meta.url,
    './extension-display-brightness-symbolic.svg',
    GLib.UriFlags.NONE,
);
const CONTRAST_ICON_URI = GLib.Uri.resolve_relative(
    import.meta.url,
    './display-contrast-symbolic.svg',
    GLib.UriFlags.NONE,
);
const LINKED_ICON_URI = GLib.Uri.resolve_relative(
    import.meta.url,
    './display-linked-symbolic.svg',
    GLib.UriFlags.NONE,
);
const UNLINKED_ICON_URI = GLib.Uri.resolve_relative(
    import.meta.url,
    './display-unlinked-symbolic.svg',
    GLib.UriFlags.NONE,
);

export function createBrightnessIcon() {
    return new Gio.FileIcon({file: Gio.File.new_for_uri(BRIGHTNESS_ICON_URI)});
}

export function createContrastIcon() {
    return new Gio.FileIcon({file: Gio.File.new_for_uri(CONTRAST_ICON_URI)});
}

/**
 * The link toggle's icon: a closed link while one slider sets all displays,
 * a link pulled apart while each display has its own.
 *
 * @param {boolean} linked - Whether one slider sets all displays.
 * @returns {Gio.FileIcon} The icon.
 */
export function createLinkIcon(linked) {
    const uri = linked ? LINKED_ICON_URI : UNLINKED_ICON_URI;
    return new Gio.FileIcon({file: Gio.File.new_for_uri(uri)});
}
