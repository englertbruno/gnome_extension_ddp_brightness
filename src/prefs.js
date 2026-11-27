// SPDX-FileCopyrightText: 2021 Bruno Englert
// SPDX-License-Identifier: GPL-2.0-or-later

import Adw from 'gi://Adw';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {buildRow} from './preferences/rowBinders.js';
import {createPreferencePages} from './preferences/preferencePages.js';
import {SignalTracker} from './preferences/signalTracker.js';

// Narrowest panes, in sp so that they grow with the text size; a window
// narrower than both together shows one pane at a time.
const MIN_SIDEBAR_WIDTH = 235;
const MIN_CONTENT_WIDTH = 405;
const DEFAULT_WIDTH = 890;
const DEFAULT_HEIGHT = 600;

/**
 * Builds the page of one section from its groups of row definitions.
 *
 * @param {Gio.Settings} settings - Extension settings.
 * @param {SignalTracker} signals - Connections released when the window closes.
 * @param {PreferencePageDefinition} definition - Section to build.
 * @returns {Adw.PreferencesPage} The page with its bound rows.
 */
function buildPage(settings, signals, definition) {
    const page = new Adw.PreferencesPage();
    for (const {title = '', description = '', rows} of definition.groups) {
        const group = new Adw.PreferencesGroup({title, description});
        for (const row of rows) {
            group.add(buildRow(settings, signals, row));
        }
        page.add(group);
    }
    return page;
}

/**
 * Builds a sidebar that lists the sections beside the selected one, and the
 * breakpoint that folds them into one pane in a narrow window.
 *
 * @param {Adw.PreferencesWindow} window - Window that shows the panes.
 * @param {Adw.ViewStack} stack - The sections, one titled page each.
 * @param {string} sidebarTitle - Title above the list of sections.
 * @returns {{splitView: Adw.NavigationSplitView, breakpoint: Adw.Breakpoint}} The panes and their breakpoint.
 */
function buildSplitView(window, stack, sidebarTitle) {
    const sidebar = new Adw.ViewSwitcherSidebar({stack});
    const sidebarView = new Adw.ToolbarView({content: sidebar});
    sidebarView.add_top_bar(new Adw.HeaderBar());

    const contentView = new Adw.ToolbarView({content: stack});
    contentView.add_top_bar(new Adw.HeaderBar());
    const contentPage = new Adw.NavigationPage({child: contentView});

    const splitView = new Adw.NavigationSplitView({
        sidebar: new Adw.NavigationPage({
            title: sidebarTitle,
            child: sidebarView,
        }),
        content: contentPage,
        min_sidebar_width: MIN_SIDEBAR_WIDTH,
    });

    const syncContentTitle = () => {
        contentPage.title = stack.get_page(stack.visible_child).title;
    };
    const visibleChildId = stack.connect('notify::visible-child', syncContentTitle);
    syncContentTitle();
    const activatedId = sidebar.connect('activated', () => {
        splitView.show_content = true;
    });
    let closeRequestId = window.connect('close-request', () => {
        window.disconnect(closeRequestId);
        closeRequestId = 0;
        stack.disconnect(visibleChildId);
        sidebar.disconnect(activatedId);
        return false;
    });

    const breakpoint = new Adw.Breakpoint({
        condition: Adw.BreakpointCondition.new_length(
            Adw.BreakpointConditionLengthType.MAX_WIDTH,
            MIN_SIDEBAR_WIDTH + MIN_CONTENT_WIDTH,
            Adw.LengthUnit.SP,
        ),
    });
    breakpoint.add_setter(splitView, 'collapsed', true);
    breakpoint.add_setter(sidebar, 'mode', Adw.SidebarMode.PAGE);

    return {splitView, breakpoint};
}

/**
 * Shows `content` instead of the window's pages. Shell's preferences dialog
 * requires a visible page, so an empty one stays behind the content.
 */
function replaceWindowContent(window, content) {
    window.add(new Adw.PreferencesPage());
    window.set_content(content);
}

/** Builds the extension's preferences and their live settings bindings. */
export default class BrightnessExtensionPreferences extends ExtensionPreferences {
    /**
     * Populates a preferences window. Closing the window disconnects every
     * handler that the rows connected.
     *
     * @param {Adw.PreferencesWindow} window - Window provided by GNOME Shell.
     */
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const signals = new SignalTracker();
        signals.connect(window, 'close-request', () => {
            signals.disconnectAll();
            return false;
        });

        const stack = new Adw.ViewStack();
        for (const definition of createPreferencePages()) {
            stack.add_titled_with_icon(
                buildPage(settings, signals, definition),
                null,
                definition.title,
                definition.iconName,
            );
        }
        const {splitView, breakpoint} = buildSplitView(window, stack, window.title);

        window.set_default_size(DEFAULT_WIDTH, DEFAULT_HEIGHT);
        window.add_breakpoint(breakpoint);
        replaceWindowContent(window, splitView);
    }
}
