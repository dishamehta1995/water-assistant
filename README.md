# Water Assistant

<img src="resources/icon.png" alt="Water Assistant logo" width="112" />

A quiet desktop companion that reminds you to drink water. A small animated avatar
walks onto your screen, waves its bottle, and lets you confirm or snooze a reminder.

**Version 1.0.1 is an unsigned prerelease, not a signed production release.**
It may contain bugs, and operating systems may block its installers. No automatic
updates are provided.

## Download and install

Download installers only from this repository's
[v1.0.1 release page](https://github.com/dishamehta1995/water-assistant/releases/tag/v1.0.1).
The repository is private: sign in to GitHub with an account that has repository
access. Downloads become available after the release build passes and the draft
is published.
See the [preview release notes](RELEASE_NOTES.md) for limitations.

| Your computer                                  | Download                                                                                                                                                                                                                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS 13 or later, Apple Silicon (M1 or newer) | [DMG](https://github.com/dishamehta1995/water-assistant/releases/download/v1.0.1/water-assistant-1.0.1-arm64-unsigned.dmg) · [ZIP](https://github.com/dishamehta1995/water-assistant/releases/download/v1.0.1/water-assistant-1.0.1-arm64-unsigned.zip) |
| macOS 13 or later, Intel                       | [DMG](https://github.com/dishamehta1995/water-assistant/releases/download/v1.0.1/water-assistant-1.0.1-x64-unsigned.dmg) · [ZIP](https://github.com/dishamehta1995/water-assistant/releases/download/v1.0.1/water-assistant-1.0.1-x64-unsigned.zip)     |
| Windows 10/11, Intel or AMD 64-bit             | [Setup EXE](https://github.com/dishamehta1995/water-assistant/releases/download/v1.0.1/water-assistant-1.0.1-windows-x64-unsigned-setup.exe)                                                                                                            |
| Windows 11, ARM64                              | [Setup EXE](https://github.com/dishamehta1995/water-assistant/releases/download/v1.0.1/water-assistant-1.0.1-windows-arm64-unsigned-setup.exe)                                                                                                          |

- **macOS:** Open the DMG and drag Water Assistant into Applications, or extract
  the ZIP and move the app there. Launch it from Applications.
- **Windows:** Run the matching setup EXE, then launch Water Assistant from the
  Start menu or desktop shortcut.
- These builds are **not signed or notarized**. Gatekeeper or SmartScreen may
  warn or block installation. Do not disable OS security protections; if blocked,
  wait for a signed release or review and build the source yourself.
- Compare the download's SHA-256 hash with the release's `SHA256SUMS.txt` before
  installing. A checksum detects corruption, but is not a publisher signature.
  macOS: `shasum -a 256 "/path/to/download"`.
  Windows PowerShell: `Get-FileHash "C:\path\to\download" -Algorithm SHA256`.

Linux and 32-bit Windows are not supported by this preview.

## First use

1. Find the droplet icon in the **macOS menu bar** or **Windows system tray**.
   Windows may place it under the hidden-icons arrow. There is no permanent Dock
   or taskbar window.
2. Choose **Settings…** to adjust your reminder interval, snooze limit, avatar size,
   screen corner, active days/hours, and messages.
3. Choose **Remind me now** from the tray to preview the avatar immediately.
   Otherwise, the default first reminder arrives after 45 minutes.
4. Choose **I drank water!** to confirm, or **Snooze** to postpone.

The default allows three snoozes per reminder cycle. An additional snooze attempt
makes the avatar mildly annoyed and requires confirmation.

### Minimize and restore Settings

The **-** button minimizes Settings without discarding unsaved edits.
Restore it from the **macOS Dock** or **Windows taskbar**, or click the
tray/menu-bar icon and choose **Settings…**. The Dock/taskbar entry is available
while Settings is open, including when minimized.
Use **Save** to apply changes or **Close** to discard unsaved changes.
The upload picker temporarily hides Settings and restores it when finished.

### Start automatically

**Launch at login** is off by default. After installing the app in its permanent
location, enable it in Settings. macOS may require approval in System Settings →
General → Login Items. Windows startup entries can also be managed in Startup apps.

### Upload your own avatar

The default adventurer avatar is already bundled. To replace it, choose
**Settings → Upload sprite sheet PNG → Save**.

Use one transparent PNG with **8 columns and 6 rows**, no gutters, and square
cells between 128 × 128 and 512 × 512 pixels. Supported overall sizes include
1024 × 768 and 4096 × 3072. Maximum file size: 16 MiB.

| Row | Animation   | Frames, left to right |
| --- | ----------- | --------------------- |
| 1   | Idle        | 4                     |
| 2   | Walk        | 8                     |
| 3   | Wave bottle | 8                     |
| 4   | Nod         | 6                     |
| 5   | Celebrate   | 8                     |
| 6   | Angry       | 6                     |

Unused cells are ignored. Walking artwork should face screen left; other actions
should mostly face the viewer. Keep scale, alignment, and the ground baseline
consistent. The app checks file format, dimensions, and size—not artwork quality.
Individual-frame folder uploads are not supported.

Uploads are copied locally; the original file is not needed afterward. Select
**My Avatar** to switch back to the bundled character.
Each upload stays in the Avatar dropdown, including after restarting the app.
Uploading another sprite sheet adds a choice instead of replacing earlier uploads.
Choose any saved avatar and click **Save** to apply it. Older uploads whose names
were not stored appear with a generated name.
To remove one, select it and choose **Delete selected avatar**, then confirm.
Deletion is immediate (even without Save), removes only the app's saved copy,
and switches to **My Avatar** if the deleted avatar was in use. The bundled
avatar cannot be deleted.

## Privacy and local data

- No account, telemetry, analytics, cloud sync, or background update checks.
- Preferences, reminder state, custom messages, and imported avatars stay in the
  app's local user-data directory.
- Typical locations: `~/Library/Application Support/Water Assistant` on macOS and
  `%APPDATA%\Water Assistant` on Windows. Older installations may retain the
  `water-pet` or `Water Pet` directory.
- Uninstalling does not automatically erase saved data. Quit the app before
  backing up or removing its data directory.
- Files you upload to GitHub when reporting a problem are shared with GitHub.
  Do not attach private settings, personal images, or credentials.

## Updating and troubleshooting

- **Updating:** Quit Water Assistant from its tray menu, install the new version,
  and reopen it. Updates are manual; saved settings normally remain in place.
- **Nothing appears:** The avatar is intentionally hidden between reminders.
  Look for the tray icon and choose **Remind me now**. Check that reminders are
  enabled and the current time falls within your selected active days/hours.
- **Settings minimized:** Restore it from the Dock/taskbar or tray/menu-bar icon.
- **Invalid avatar:** Verify the grid above and use PNG with real transparency.
- **Startup reports invalid saved data:** Back up the data directory before
  renaming the invalid `water-pet.json`. Do not delete it without a backup if you
  want to retain reminder history.
- **Quit:** Choose **Quit Water Assistant** from the tray.

Report reproducible bugs through
[GitHub Issues](https://github.com/dishamehta1995/water-assistant/issues), including
your OS, processor architecture, app version, steps, and any visible error.
This is a convenience reminder, not medical advice.

## Development and release preparation

Node.js 24 LTS and npm are recommended:

```bash
npm ci
npm test
npm run lint
npm run build
npm run dev
```

See [development and packaging](docs/DEVELOPMENT.md) for architecture and build
commands. The release workflow builds macOS arm64/x64 and Windows arm64/x64
installers, smoke-tests each on its native runner, and prepares checksums and a
**draft prerelease** for a matching version tag. A manual workflow run only
produces test artifacts.

Before creating or publishing a tag:

- Review dependency audit findings; preparation currently reports a high-severity
  build-tool dependency issue and moderate findings. No clean audit is claimed.
- Run all tests, lint, build, and the packaged smoke test on each target platform.
- Manually check installation, tray restore, avatar upload, login startup, and
  uninstall on both operating systems.
- Update the version and release notes together. Never include signing credentials.
- Review the draft, installer names, checksums, and known limitations before
  deliberately publishing it.

The source is currently **unlicensed**; no open-source license is granted.
Public availability of source code or artwork does not itself grant
redistribution rights.
