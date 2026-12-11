# Water Assistant 1.0.0 — Public preview

An unsigned preview of a local-only desktop hydration companion for macOS and
Windows. This is not a signed production release.

## Included

- Configurable reminders, active days/hours, snooze limits, and custom messages.
- A bundled 40-frame adventurer avatar, played directly from a single PNG sheet.
- Single-PNG custom avatar uploads with local persistence and size/grid validation.
- A droplet app icon and logo.
- Settings minimization to the tray and restoration without losing unsaved edits.
- A movable upload picker that is not covered by Settings.
- Opt-in launch at login and persisted reminder deadlines.

## Installation and first launch

Use the installer matching your OS and processor. macOS 13+ supports Apple Silicon
and Intel builds; Windows builds target x64 and ARM64. Drag the macOS app to
Applications or run the Windows setup EXE.

The app starts quietly in the menu bar/system tray, not a permanent Dock/taskbar
window. Choose **Settings…** to configure it or **Remind me now** to preview it.
Restore minimized Settings from the tray. Launch at login is off by default.

Verify installer hashes against `SHA256SUMS.txt`. Hashes detect corruption; they do
not replace code signing or identify a trusted publisher.

## Known limitations

- Installers are unsigned; macOS builds are not notarized. Gatekeeper or
  SmartScreen may block them. Do not disable OS security protections.
- No automatic updates, cloud sync, accounts, telemetry, or analytics.
- Custom avatars require an 8 × 6 PNG grid with square 128–512px cells, up to 16 MiB.
  Folder uploads are no longer supported; previously saved frame packs remain readable.
- AI-generated sheets can contain alignment artifacts; the app does not repair artwork.
- Platform/architecture validation must be completed through the release workflow
  and manual installation checks before the draft is published.
- Dependency audit findings remain in build tooling, including a high-severity
  transitive dependency issue. Review these before publication; this preview
  must not be presented as security-audited or production-ready.
- Source code and artwork have no open-source redistribution license.

Settings and imported avatars stay in the local app-data directory. Quit the app
before upgrading, backing up, or removing saved data. This app is a convenience
reminder, not medical advice.
