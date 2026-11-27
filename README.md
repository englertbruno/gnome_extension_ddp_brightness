# Adjust Display Brightness 2

Control your external monitors' brightness directly from GNOME Shell using
DDC/CI. Adjust one display or all of them together, with optional controls for
contrast, RGB levels, and your built-in display.

[Install from GNOME Extensions](https://extensions.gnome.org/extension/9885/adjust-display-brightness-2/)

<img src="docs/screenshots/extension-menu.png" alt="Brightness controls in the GNOME Shell menu" height="320">
<img src="docs/screenshots/settings-panel.png" alt="Adjust Display Brightness settings" height="320">

## Features

- A brightness slider for each display, or one linked slider for all displays.
- Controls in the top bar, or as sliders and a menu tile in GNOME Quick Settings.
- Choose which external monitors the extension controls.
- Mouse-wheel adjustments and configurable keyboard shortcuts.
- Optional built-in display control.
- Contrast and RGB sliders for monitors that support them.
- Show or hide percentage labels and brightness popups.

## Installation

You need **GNOME Shell 50 or 51**, **ddcutil 1.3 or newer**, and an external monitor
that supports DDC/CI. Enable DDC/CI in the monitor's own settings if needed.

Install `ddcutil` with your distribution's package manager:

| Distribution     | Command                       |
| ---------------- | ----------------------------- |
| Debian or Ubuntu | `sudo apt install ddcutil`    |
| Fedora           | `sudo dnf install ddcutil`    |
| Arch Linux       | `sudo pacman -S ddcutil`      |
| openSUSE         | `sudo zypper install ddcutil` |

Check that your regular user can detect the monitors, without `sudo`:

```shell
ddcutil detect
```

Then install and enable the extension from
[GNOME Extensions](https://extensions.gnome.org/extension/9885/adjust-display-brightness-2/).
If detection fails or reports permission errors, run `ddcutil environment` and
follow its suggested fixes.

## Usage

Open the brightness menu to adjust each display with its own slider. With two or
more displays, the **link toggle** at the top of the menu switches to one slider
that sets all displays together, and back. Its icon is a closed link while the
displays are linked and a link pulled apart while they are not. You can also scroll over the
extension's top-bar icon or Quick Settings tile to adjust brightness.

In Quick Settings, the brightness sliders sit below GNOME's own sliders, with the
link toggle on the first of them. The **Display Brightness** tile opens a menu with
**Reload Displays**, **Logs** (unless it is turned off in the settings) and
**Settings**. While each
display has its own slider, the menu also shows the contrast and RGB sliders
turned on in the settings, for the displays that support them.

The default keyboard shortcuts adjust all included displays:

- **Ctrl + Super + Page Up** — increase brightness.
- **Ctrl + Super + Page Down** — decrease brightness.

Choose **Settings** in the brightness menu, or open the extension's preferences
from the Extensions app, to change its location, visible controls, controlled
monitors, shortcuts, and adjustment steps. Contrast and RGB controls depend on
your monitor's capabilities.

## Help and bug reports

Use **Reload Displays** in the menu after reconnecting a monitor or changing its
setup.

When reporting a problem, include your GNOME Shell and ddcutil versions, monitor
model, connection type, and the relevant output from **Logs** in the
extension's menu.

## Support

You can support development through [Patreon](https://www.patreon.com/BrunoEnglert)
or [Buy Me a Coffee](https://www.buymeacoffee.com/brunoenglert).

## License

[GNU General Public License v2](LICENSE).
