# Development and packaging

<img src="../resources/icon.png" alt="Water Assistant logo" width="96" />

A small, local-only desktop hydration companion for macOS and Windows. It stays hidden until
a water reminder is due, walks in, waves a bottle, and leaves after your response.

For installation and everyday use, see the [user guide](../README.md).
The following sections include implementation history and earlier validation
results; they are not evidence that the current preview has passed every
platform's release checks. The current [release notes](../RELEASE_NOTES.md) and
workflow are authoritative for preview distribution.

## Architecture audit and evolution

The starting implementation already provided a sandboxed transparent Electron
window, sender-checked typed preload APIs, validated local JSON preferences, a
testable main-process timer, and a placeholder CSS avatar. The window and scheduling
foundations remain; the placeholder has been replaced by the bundled PNG avatar.
Its limitations were an always-visible pet, a combined timing/lifecycle class,
unlimited snoozes, and in-memory-only reminder deadlines.

The evolved design separates a pure reminder state machine, a timestamp-based
background scheduler, atomic local persistence, and an independent renderer
animation engine. Main owns reminder IDs, snooze rules, and all deadlines. React
only presents snapshots and submits reminder-specific actions. Preferences and
reminder state are committed together before an accepted transition is published.

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

Use Node.js 22.18+ or a newer supported LTS release with npm (the test runner uses
Node's built-in TypeScript stripping). If Node.js is installed through nvm,
ensure your shell loads nvm before running the commands below:

```bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
```

### Install

```bash
$ npm install
```

With npm 12 and the Microsoft package mirror, if installation fails with
`EALLOWREMOTE` for `ms-feed-25.pkgs.visualstudio.com`, map that mirror's tarball
URLs to the configured registry for the install:

```bash
npm install --replace-registry-host=https://ms-feed-25.pkgs.visualstudio.com/1es-public/_packaging/npm-public/npm/registry/
```

### Development

```bash
$ npm run dev
```

React changes use Fast Refresh; main/preload changes rebuild and restart Electron.
No browser or backend is needed. Choose **Screen position** in Settings to place
the assistant at the bottom left or bottom right of the primary display's work
area. Dragging is disabled; the avatar and transparent areas pass mouse input
through to other applications on macOS and Windows. Bubble controls and Settings
remain interactive.

### Using your pet

- The pet and its native window are hidden between reminders. Use the menu-bar
  tray to open **Settings**, **Remind me now**, or **Quit Water Assistant**. The Dock icon
  remains hidden. There is no permanent desktop toolbar.
- The **-** (Minimize) button at the top of Settings hides it to the tray without losing unsaved
  edits. Choose **Settings** from the tray to restore it. Reminders continue to
  be scheduled, but the window stays hidden until you restore or close Settings.
- On Windows, use the notification-area/system tray (possibly under the hidden
  icons arrow). The assistant has no permanent taskbar button.
- **Launch at login** is opt-in and off for a new installation. Install/move the
  app to its permanent location first, then enable it in Settings. This toggle
  applies immediately and reads actual OS state rather than a second saved flag.
  macOS may require approval under **System Settings → General → Login Items**;
  Windows startup entries can be disabled under **Settings → Apps → Startup**.
  Startup is quiet; reminders follow their saved deadlines. Development and
  explicit `--user-data-dir` profiles cannot change system login registration.
- The first regular reminder is due after 45 minutes. It walks in, waves its
  bottle, and says **Hey, time to hydrate!**.
- Choose **I drank water!** to celebrate with **Yay! Good job!**, walk out, reset
  escalation, and schedule the next regular reminder.
- Choose **Snooze 10 min** to nod, say **Okay, I'll be back!**, walk out,
  increment the snooze count, and schedule the next reminder.
- After one snooze: **It's been 10 minutes. Hydrate now!** with the same actions.
- The default allows **three snoozes per reminder cycle**. The third accepted
  snooze says **You've snoozed me twice already!**, then walks out normally.
  That warning does not appear merely because the third reminder has arrived.
- Once the allowed snoozes have been used, the next reminder still offers both
  actions. Only another **snooze attempt** makes the pet angry and displays
  **You already sent me away multiple times. Not again.** The pet stays visible
  with **only** confirmation; no snooze is counted and no new deadline is scheduled.
- Settings place the pet at the bottom left or right. It remains anchored to the
  selected corner when the display's work area changes. Old custom drag coordinates
  are cleared, retaining the selected side.
- Settings support interval (1–1440 minutes), snooze duration (1–240 minutes),
  allowed snoozes (0–100; default 3), avatar size
  (160–360px), enabled/disabled, active days/hours, screen position, and six custom
  messages. **My Avatar** is the default avatar. Use **Upload sprite sheet PNG**
  to import your own animated PNG sheet, then **Save** to apply it. The Avatar
  selector switches between your custom pack and My Avatar. Existing Droplet selections
  migrate to My Avatar without resetting reminders or other preferences.
- Messages are plain text (1–160 characters). `{snoozeMinutes}` expands to the
  duration of the last accepted snooze. Defaults use exactly the wording above;
  changing the snooze setting changes the button and actual duration.
- The hand-drawn oval speech bubble sits above the avatar's canvas. Compact actions stay in one row. The small
  bubble contains only the reminder and its actions; Settings are available from
  the menu-bar tray. Long custom messages scroll
  inside the oval. The bubble disappears as soon as walking out begins.
- The UI follows [the portfolio's](https://mehtadisha.vercel.app/) typography and
  palette: Arial/Helvetica text, Georgia headings, cream surfaces, rose accents,
  warm borders, and dark pill buttons. Fonts are local system fonts, so no remote
  requests or new dependencies are needed; the desktop background stays transparent.

### Scheduling and persistence

- Countdown intervals start when the pet finishes walking out. A snooze captures
  its duration when accepted, so changing settings cannot alter that countdown.
- Active days use local weekdays (Sunday = 0). Active hours include the start and
  exclude the end; overnight hours belong to their **starting** day. With Monday
  22:00–06:00, Tuesday at 03:00 is included. All days are active by default, with
  the hours restriction disabled.
- Outside active times, the pet hides without forgetting escalation. An accepted
  response is settled once, even if an active window ends during its animation.
- Disabling reminders hides the pet and pauses delivery without clearing snooze
  history. Enabling resumes the persisted deadline, deferring it to an active time
  if necessary. Changing a regular interval rebases a hidden regular countdown;
  it does not change a snoozed countdown.
- A refused snooze remains blocked across restarts, disabled reminders, and active
  hours. Raising the allowed count above the count already used unlocks snoozing
  without clearing history. Lowering it never cancels an already accepted snooze.
  Setting the limit to 0 refuses the first snooze attempt.
- Sleep/wake and restarts reconcile timestamps. Missed intervals never generate
  a backlog. Interrupted response animations settle using their original exit
  time; an overdue next reminder starts at most one fresh entrance.
- Each entrance has a persisted ID. Actions carry that ID and are accepted only
  in an actionable phase, preventing duplicate clicks and stale renderer actions.

Settings and the complete reminder lifecycle are validated and atomically saved
together in `water-pet.json` inside Electron's `userData` directory (normally
`~/Library/Application Support/Water Assistant` on macOS for new installations).
The legacy data filename is intentionally retained. Existing data in
`~/Library/Application Support/water-pet` or `~/Library/Application Support/Water Pet`
continues to be used after the rename, unless the new location already has saved
data. An explicit `--user-data-dir` always takes precedence, including for tests.
On Windows, new installations normally use `%APPDATA%\Water Assistant`.
Paths come from `app.getPath('userData')`, not hard-coded macOS directories.
The same legacy-directory migration applies on Windows. The installer does not
erase preferences on uninstall. Imported avatar packs are copied as private JSON
files containing PNG data under `path.join(app.getPath('userData'), 'avatars')`.
The original file or folder is not needed after importing; nothing is uploaded to a server
or written into the app bundle. Imported packs remain locally stored even if you
close Settings without saving or replace a pack later.
Existing `preferences.json`
is migrated on first launch without modifying the legacy file. Storage failures
are reported; failed writes consume neither an action nor a snooze. Invalid files
stop startup explicitly rather than silently erasing reminder history. To recover,
back up/rename the invalid file; a remaining legacy file is imported again.
Version-one lifecycle files are atomically upgraded to version two, preserving
counts, deadlines, positioning, and custom messages. The previous automatic angry
prompt after two snoozes becomes an actionable prompt, allowing the third snooze.

### Architecture

- `src/main/reminder-state.ts`: pure state transitions, action validation,
  escalation rules, animation deadlines, and persisted-state validation.
- `src/main/reminders.ts`: independent background scheduler with an injectable
  clock, active-calendar evaluation, persistence-before-publication, and wake
  reconciliation. It never depends on mounted React components.
- `src/main/index.ts`: hidden/floating native window, tray, display positioning,
  wake handling, and sender-checked IPC.
- `src/main/desktop.ts`: guarded floating-window integrations, work-area bounds
  in Electron device-independent pixels, and OS-managed login startup.
- `src/main/settings.ts`: atomic local state/preferences persistence and migration.
- `src/shared/`: settings schema/defaults and typed IPC contracts.
- `src/preload/`: only the narrow `window.waterAssistant` bridge; no generic IPC,
  filesystem, Node.js, or Electron API is exposed.
- `src/renderer/src/avatar/engine.ts`: presentation mapping for all eight visual
  states and message selection, independent of timing and scheduling.
- `src/main/avatars.ts`: bounded sprite-sheet imports and private avatar-pack storage,
  with read compatibility for previously saved frame packs.
- `src/renderer/src/avatar/Avatar.tsx`: a non-interactive wrapper for bundled and
  custom PNG characters. The visual contract
  remains separate from reminder scheduling.
- `src/renderer/src/avatar/FrameAvatar.tsx`: frame playback and active-sequence
  preloading. Playback follows phase timestamps, stops on unmount, and respects
  reduced-motion preferences. Asset failures are shown in the existing error UI.
- `src/renderer/src/App.tsx`: snapshot subscription, action submission, and one
  moving group containing both the avatar and its speech bubble. CSS animation
  progress uses main-process phase timestamps; no animation-end event can advance
  reminder rules.
- `src/renderer/src/components/Settings.tsx`: compact, scrollable settings panel.

The renderer is sandboxed with context isolation, no Node integration, blocked
navigation/popups, and a content security policy.

### Bundled PNG avatar

The default **My Avatar** uses the supplied adventurer sprite sheet at
`src/renderer/src/assets/avatars/my-avatar.png`. It is already bundled: users
do not need to create an avatar folder or download separate frames. Choose
**Remind me now** from the tray to preview it. The app icon/logo remains separate.

The supplied sheet is 1024 × 768 with 128px cells. It is rendered directly from
one PNG without slicing, enlarging the source file, or reprocessing its artwork.
`src/renderer/src/avatar/sequences.ts` maps each animation to its row and valid
columns. The earlier numbered source artwork is retained but no longer imported
or bundled. The internal `my-pet` preference ID is retained for compatibility.

### Custom animated avatars

In Settings, choose **Upload sprite sheet PNG** and select a single transparent
PNG, up to 16 MiB. Use an **8-column × 6-row** grid with square cells between
128px and 512px: 1024 × 768 and 4096 × 3072 are both supported. Rows are played
left-to-right with no gutters:

| Row | Action | Used columns |
| --- | --- | --- |
| 1 | idle | 1–4 |
| 2 | walk | 1–8 |
| 3 | wave-bottle | 1–8 |
| 4 | nod | 1–6 |
| 5 | celebrate | 1–8 |
| 6 | angry | 1–6 |

Unused cells are ignored. Draw walking frames facing screen left, and the other
actions mostly facing the viewer. Only walking is mirrored when moving right.
The app validates PNG decoding, dimensions, and size; it cannot judge artwork
direction, frame alignment, or animation quality.

The upload picker is a standalone, movable system dialog.
Settings automatically hides while the picker/import is active so its always-on-top
window cannot cover the picker. It returns after selection, cancellation, or an
import error, retaining unsaved edits.

New uploads accept only a single PNG sprite sheet. Folder-based individual-frame
uploads are no longer available. Previously saved frame packs remain readable,
so removing the upload option does not break an existing custom avatar. Invalid
images, incompatible grids, oversized files, and symbolic links are rejected
without changing your saved avatar.

Use matching canvas dimensions, a consistent ground baseline, and transparent
backgrounds for smooth playback. Both walking directions share the `walk` sequence.
All avatars use the same action timing, including phase-fitted one-shot animations
and reduced-motion support. Frames are not automatically repositioned; align the
artwork within each cell yourself. Choose **Save**, then **Remind me now**
from the tray to see the imported character.

- My Avatar renders at twice the saved size level (the standard 120 level displays
  at 240px). Settings show the displayed pixel size; existing size levels are retained.
- The avatar canvas sits at the bottom edge of the window. Its bubble stays
  above the full cell, without assumptions about character head padding.
- Idle, walking, and angry sequences loop. Walking targets 60ms frames, fitted to
  complete strides within each entrance/exit (five cycles at 65ms per frame in a
  2.6-second walk). Frame playback and travel use the same phase timeline.
  Travel accounts for the window width and full avatar canvas,
  so the character starts just off-screen rather than walking unseen for half
  the phase. Interrupted legacy walks fit complete strides to their saved duration.
  Timed walks hold the final pose until the next main-process state arrives,
  avoiding a flash back to frame one. The default sheet is pre-decoded when
  the renderer starts, avoiding a cold-load pause on the first entrance.
- Active-sequence sources are decoded before playback. Sprite-sheet animation
  moves one image behind a cell-sized clipping container; it never stretches an
  individual frame or displays unused cells. Legacy folder avatars swap between
  preloaded image URLs. Playback uses the browser's animation clock.
- Bottle waving, nodding, and celebration play once, fitted to the existing
  main-process phase duration, then hold the last frame.
- Walking frames face left by default and are mirrored when moving right.
- Hidden reminders mount no avatar and run no frame playback.
- Reduced motion freezes the image sequence; reminder timing remains unchanged.

### State transitions

| State         | Next transition                                                                            |
| ------------- | ------------------------------------------------------------------------------------------ |
| Hidden        | A due, eligible deadline starts walk-in (2.6s)                                             |
| Entering      | Wave the water bottle (1s)                                                                 |
| Waving        | Idle prompt, or the angry prompt if a previous over-limit attempt remains blocked          |
| Awaiting      | Confirmation → celebrate; allowed snooze → nod; over-limit attempt → angry without leaving |
| Angry         | Confirmation → celebrate; no additional snooze                                             |
| Acknowledging | Show acknowledgment for 1.4s, then walk out                                                |
| Celebrating   | Show celebration for 1.8s, then walk out                                                   |
| Leaving       | After walking out (2.6s), hide, update snooze count, and persist the next deadline         |

Avatar states are `hidden`, `walk-in`, `idle`, `wave-bottle`, `nod`, `celebrate`,
`angry`, and `walk-out`. The main process controls lifecycle timing, not CSS.

### Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

The automated tests cover three accepted snoozes and a refused fourth attempt,
configurable/zero limits, limit changes, persisted blocking, version-one migration,
hidden speech during departure, renamed-app data compatibility,
exact default messages, duplicate/stale actions, persisted restarts, sleep/wake,
active days/overnight hours, failed-write retries, legacy migration, and validation.
Avatar tests cover playback looping, phase-fitting, reduced motion, selection
compatibility, and PNG frame dimensions/alpha-channel format.
Desktop tests cover negative/small work areas, macOS-only API guards, opt-in
login registration, matching Windows executable/arguments, OS approval state,
and isolation from system startup settings during development/tests.

### Cross-platform audit and behavior

Before this extension, the main process already guarded Dock and all-workspace
calls for macOS and used Electron's portable storage APIs. The gaps were a fixed
18px tray bitmap, no login integration, window dimensions that could exceed
small work areas, only partial Windows installer configuration, and no CI release
pipeline. Scheduling, timestamp reconciliation, PNG playback, context isolation
and IPC validation were already shared and remain platform-independent.

- macOS retains the floating window level, all-workspace/full-screen option and
  hidden Dock icon. Windows uses ordinary topmost behavior and its multi-size
  ICO tray resource; no macOS Dock/workspace/login arguments are called there.
- Transparent, frameless, non-resizable windows and pointer forwarding remain
  shared. Controls are interactive, with click-through elsewhere. Settings uses
  a normal interactive window.
- **Dragging remains disabled**, as explicitly confirmed for v1. Bottom-left/right
  selection anchors to the primary display's **work area**, excluding menu bars,
  Dock/taskbar. Its device-independent coordinates handle DPI scaling and negative
  origins. Windows shrink below 360×600 only when the work area is smaller.
  Display addition/removal, resolution/DPI/work-area changes and resume re-anchor it.
- The tray/scheduler survive window closure; a second launch opens Settings
  instead of starting duplicate reminders. Mac application activation also opens
  Settings. No auto-start entry is written at first launch.
- Login startup uses macOS login items or the Windows per-user startup registry
  via Electron. Windows uses the installed executable path, not Squirrel's
  `Update.exe`, with identical read/write arguments. The NSIS uninstall hook
  removes this app's login values on real uninstall, but preserves them on upgrade.

### Build

#### macOS distribution

The existing electron-vite / electron-builder pipeline builds the main process,
preload, and React renderer before packaging. The permanent application name is
**Water Assistant** and its bundle ID is **`io.github.dishamehta1995.waterassistant`**.
Keep this ID stable across future releases. The version comes from `package.json`
(currently `1.0.1`). Electron 44 requires **macOS 13 or later**.

Build on macOS with Xcode Command Line Tools installed (`xcode-select --install`).
Use `npm ci` to reproduce the locked dependencies, then:

```bash
# One universal DMG and ZIP for Apple Silicon and Intel (recommended)
npm run build:mac

# Optional smaller, architecture-specific installers
npm run build:mac:arm64
npm run build:mac:x64
```

| Command           | DMG (matching `.zip` also generated)       | Application bundle                       |
| ----------------- | ------------------------------------------ | ---------------------------------------- |
| `build:mac`       | `dist/water-assistant-1.0.0-universal.dmg` | `dist/mac-universal/Water Assistant.app` |
| `build:mac:arm64` | `dist/water-assistant-1.0.0-arm64.dmg`     | `dist/mac-arm64/Water Assistant.app`     |
| `build:mac:x64`   | `dist/water-assistant-1.0.0-x64.dmg`       | `dist/mac/Water Assistant.app`           |

These commands type-check first, never publish, and require a **Developer ID
Application** signing identity. Hardened runtime and the existing entitlements
are enabled. Configure signing/notarization credentials outside the repository,
for example an installed certificate selected with `CSC_NAME` (or `CSC_LINK`
and `CSC_KEY_PASSWORD`) and a stored notarytool profile:

```bash
export CSC_NAME="Developer ID Application: Your Name (TEAMID)"
export APPLE_KEYCHAIN_PROFILE="water-assistant-notary"
npm run build:mac

# After a signed, notarized release build:
xcrun stapler validate "dist/mac-universal/Water Assistant.app"
spctl --assess --type execute --verbose=2 "dist/mac-universal/Water Assistant.app"
```

Create the keychain profile with `xcrun notarytool store-credentials` using your
Apple Developer credentials. electron-builder runs notarization when supported
credentials are supplied; **signing alone does not guarantee notarization**.
Do not distribute a release until notarization/stapling and Gatekeeper assessment
pass. No signing identity is bundled, and no credentials belong in source control.
This checkout has no installed Developer ID certificate, so public signing and
notarization have not been verified here.

For **local testing only**, without Apple Developer credentials:

```bash
npm run build:mac:unsigned
```

This explicitly uses an ad-hoc signature, disables hardened runtime/notarization
for the test build only, and writes
`dist/water-assistant-1.0.0-universal-unsigned.dmg`. It is **not a notarized public
release** and may be blocked by Gatekeeper on another Mac.
The matching `dist/water-assistant-1.0.0-universal-unsigned.zip` is also generated.

**macOS 27 DMG workaround:** electron-builder's bundled `dmgbuild` helper fails
on this machine with `Unable to detach device cleanly / Resource busy`, even
though app packaging succeeds. An explicit native-folder-image command avoids
that helper; it is not an automatic or silent fallback:

```bash
# Create the universal test application without invoking the DMG helper:
npm run build:mac:unsigned -- --dir
# Package that existing application using macOS hdiutil:
npm run build:mac:dmg-native
# Optional matching ZIP from that same prebuilt app:
npx electron-builder --mac zip --universal --prepackaged "dist/mac-universal/Water Assistant.app" --publish never --config.mac.forceCodeSigning=false '--config.mac.artifactName=${name}-${version}-${arch}-unsigned.${ext}'
```

For a signed release use `npm run build:mac -- --dir` before the same native
command. It verifies the existing app's code signature and bundle identity,
preserves the app via `ditto`, includes the branded volume icon and Applications
shortcut, and uses the default Finder layout rather than the builder's custom
icon positions. It labels apps without a Developer ID signature `-unsigned`;
it does not sign or notarize them. Optional arguments select a prebuilt
architecture: `npm run build:mac:dmg-native -- arm64` or `-- x64`.
All installers are written to `dist/`; the app must already exist in the
corresponding bundle path in the table.

The supplied glossy blue water-droplet mascot is the app's brand/logo, distinct
from the selectable animated avatar. The Settings header, native window, tray,
and packaged app/installer icons use this artwork. It is centered on a transparent
square canvas without stretching or cropping.

The artwork is stored as a 1024px `build/icon.png`,
a full-resolution `build/icon.icns`, a multi-size `build/icon.ico`, and the
runtime/menu-bar `resources/icon.png`. Windows uses the same multi-size icon as
`resources/icon.ico`. The original supplied file is not needed
to build. DMG metadata includes the product/version title and Applications
shortcut. The standard electron-builder DMG also uses a warm background and
explicit icon positions.

The package allowlist includes only `out/**`, `resources/**`, and application
metadata, plus the production dependencies electron-builder resolves.
The **single default sprite sheet** and brand logo are explicitly imported by Vite
and copied into `out/renderer/assets/`; shared defaults/messages are compiled into the main and
renderer bundles. The runtime icon is unpacked from ASAR for native access.
User preferences remain writable under `userData`, never in the app bundle.
Source files, tests, build scripts, development dependencies, source maps,
environment files, and repository files are not shipped. electron-builder's own
publishing is disabled (`--publish never`); the release workflow uploads installers
only after testing. There is no updater dependency, feed or runtime update check:
there are **no auto-updates**.

**Verified locally:** the universal DMG was generated through the native command,
its checksum and contents verified, and its application copied outside the
checkout. Both the arm64 and x64/Rosetta launches loaded via `file://`, decoded
all 40 packaged frames, displayed Settings and reminders, accepted confirmation,
and retained preferences/deadlines after restart. An intentionally invalid
development-server URL was supplied and no HTTP requests occurred. The original
avatar files matched the packaged copies byte-for-byte. Testing on a physical
Intel Mac and testing a signed/notarized download remain release checks.

To install, open the DMG and drag **Water Assistant.app** to **Applications**.
Launch it there; it lives in the menu bar and hides between reminders, so there
is intentionally no permanent Dock icon or window.

#### Windows distribution

Build on Windows with Node.js 24 LTS and npm. Use a native x64 or arm64 host for
testing the corresponding executable (CI provides both).

```powershell
npm ci
npm test
npm run build:win:x64
npm run build:win:arm64
# Both separate installers:
npm run build:win
```

Production commands require a Windows code-signing certificate through `CSC_LINK`
and `CSC_KEY_PASSWORD`, configured outside source control. For explicit unsigned
local testing use `npm run build:win:unsigned`; it labels installers `-unsigned-setup`.

| Architecture | NSIS installer                                       | Unpacked executable                           |
| ------------ | ---------------------------------------------------- | --------------------------------------------- |
| x64          | `dist/water-assistant-1.0.0-windows-x64-setup.exe`   | `dist/win-unpacked/water-assistant.exe`       |
| arm64        | `dist/water-assistant-1.0.0-windows-arm64-setup.exe` | `dist/win-arm64-unpacked/water-assistant.exe` |

Install on Windows 10/11 with the matching processor architecture. The assisted
NSIS installer defaults to per-user installation, allows a directory choice,
creates shortcuts and preserves data on uninstall. It does not launch the app
automatically at installer completion; use the installed shortcut. Unsigned
installers may trigger SmartScreen; signing does not immediately guarantee
SmartScreen reputation.

#### Native packaged-app tests

```bash
# macOS: copied app outside checkout; optional x64 on Apple Silicon needs Rosetta
npm run test:packaged -- "dist/mac-universal/Water Assistant.app"
npm run test:packaged -- "dist/mac-universal/Water Assistant.app" x64
```

```powershell
# Windows: run on the matching native host/Node architecture
npm run test:packaged -- "dist/win-unpacked/water-assistant.exe"
# arm64:
npm run test:packaged -- "dist/win-arm64-unpacked/water-assistant.exe"
```

The reusable smoke test copies the app to a temporary directory, forces an invalid
development-server URL, uses an isolated profile, checks `file://` loading, all
40 occupied cells in the decoded sprite sheet, topmost/fixed window flags and transparent captured pixels,
both screen corners, Settings, snooze/exit and exact restart persistence. It
cleans up its own app processes/files and never changes real login registration.

Manual release checks on **each OS/CPU**, beyond automation:

1. Install from DMG/ZIP or NSIS and launch without a dev server.
2. Verify visible transparency/click-through, always-on-top, all animation phases,
   both corners, 100%/150%/200% display scaling, taskbar/Dock movement and monitor
   unplug/reconnect. Windows cannot guarantee drawing above exclusive fullscreen
   applications or the secure desktop.
3. Exercise three snoozes, refusal of the fourth, confirmation, active hours,
   sleep/wake, system-clock changes, restart and second-instance launch.
4. From the permanent installed location, toggle launch at login; approve it
   where required, log out/in, confirm quiet single-instance startup, then disable.
   Verify OS-disabled startup entries show an approval warning. Verify Windows
   upgrade preserves registration and uninstall removes it without erasing data.
5. Test a real downloaded signed/notarized app against Gatekeeper/SmartScreen.

Windows runtime and actual login/logout behavior cannot be validated on this
macOS workstation; the workflow performs Windows installation and native smoke
tests when run. Physical Windows x64/arm64 and signed-download manual checks
remain necessary before declaring full production compatibility.

#### GitHub Actions releases

`.github/workflows/release.yml` runs on a pushed version tag or manually via
**Actions → Desktop preview release → Run workflow**. The build matrix uses native
`macos-15` (arm64), `macos-15-intel` (x64), `windows-2025` (x64), and
`windows-11-arm` (arm64) hosted runners. These labels support public repositories;
runner availability/policy for private repositories may differ
([GitHub runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)).
CI builds separate macOS architecture files; the local universal build remains
available. Each job installs locked dependencies, tests, lints, builds and runs
the packaged smoke test. Windows also silently installs/uninstalls the NSIS EXE.

The current workflow deliberately creates **unsigned previews only**. It does
not consume signing secrets and disables automatic certificate discovery.
macOS builds are ad-hoc signed, not Developer ID signed or notarized. Windows
installers have no publisher signature. Do not describe them as trusted stable
releases or instruct users to disable OS protections.

All four native build jobs must pass before `scripts/prepare-release.ts` accepts
their status records and exactly six expected installer files. The script
generates SHA-256 checksums and download links from the current package version
and `RELEASE_NOTES.md`. To validate a downloaded/merged artifact directory:

```bash
npm run release:prepare -- release v1.0.1
```

Tag-triggered builds create a **draft prerelease** with checksums. A maintainer
must review and publish that draft explicitly. Only the draft-release job has
`contents: write`; build jobs are read-only. Adding production signing later
requires separately configuring certificates, notarization, verification, and
the release policy; setting a secret alone does not change this preview workflow.

After committing/pushing reviewed changes, update the version in `package.json`
and `package-lock.json` together, then tag that exact version, for example:

```bash
git tag v1.0.1
git push origin v1.0.1
```

The tag must match `v` + `package.json`'s version. No tag is created automatically.
All four builds must pass before DMG, ZIP and EXE assets are attached to the
tag's draft GitHub prerelease. Manual workflow runs keep downloadable Actions
artifacts for 14 days but do **not** create a release. Review dependency audit
findings and complete manual platform checks before publishing. This workflow
has not yet been executed remotely from this change.

Linux remains outside this distribution milestone (`npm run build:linux` is retained).

### Milestone limitations

- The bundled My Avatar sprite sheet and custom single-PNG uploads are implemented.
  Previously saved frame-folder avatars remain readable, but new folder uploads are not supported.
  Downloadable animation packs, other reminder types, and auto-updates
  remain future work.
- Native window dimensions are normally fixed at 360×600 and clamp to smaller
  work areas; character size changes inside that window.
  Settings temporarily replace the pet; scheduling continues in the background.
- Workspace/full-screen visibility depends on macOS and the foreground app.
  Linux packaging/native interaction and Windows manual interaction remain unverified.
- Earlier macOS bundles and a universal local-test DMG were verified. Trusted
  production distribution still requires a Developer ID certificate and successful
  notarization. The current public preview is explicitly unsigned/ad-hoc signed.
- Windows NSIS compilation, installation and native interaction are checked in
  CI, not on this macOS workstation. No Windows runtime result is claimed until
  those jobs and manual release checks pass.

Source: [water-assistant](https://github.com/dishamehta1995/water-assistant).
