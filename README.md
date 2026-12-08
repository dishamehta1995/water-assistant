# Water Assistant

A small, local-only desktop hydration companion for macOS. It stays hidden until
a water reminder is due, walks in, waves a bottle, and leaves after your response.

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
  messages. **My Pet** is the default and only avatar. Existing Droplet selections
  migrate to My Pet without resetting reminders or other preferences. Avatar
  uploads are planned, not implemented.
- Messages are plain text (1–160 characters). `{snoozeMinutes}` expands to the
  duration of the last accepted snooze. Defaults use exactly the wording above;
  changing the snooze setting changes the button and actual duration.
- The hand-drawn oval speech bubble sits close to the visible head, accounting
  for transparent PNG padding. Compact actions stay in one row. The small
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
- `src/main/settings.ts`: atomic local state/preferences persistence and migration.
- `src/shared/`: settings schema/defaults and typed IPC contracts.
- `src/preload/`: only the narrow `window.waterAssistant` bridge; no generic IPC,
  filesystem, Node.js, or Electron API is exposed.
- `src/renderer/src/avatar/engine.ts`: presentation mapping for all eight visual
  states and message selection, independent of timing and scheduling.
- `src/renderer/src/avatar/Avatar.tsx`: avatar component registry and a
  non-interactive wrapper for the bundled PNG character. The visual contract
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

The forty numbered frames live under `src/renderer/src/assets/avatars/my-pet/`.
My Pet is selected automatically. Choose **Remind me now** from the tray to
preview the character.

`src/renderer/src/avatar/my-pet.ts` explicitly imports the required numbered PNGs
and configures playback. Missing files fail the build; extra sprite sheets and
macOS metadata files are not imported or bundled. Original artwork is not modified.

- My Pet renders at twice the saved size level (the standard 120 level displays
  at 240px). Settings show the displayed pixel size; existing size levels are retained.
- My Pet's feet sit at the bottom edge of the pet window, compensating for the
  PNG pack's ground padding. Its bubble stays aligned with it.
- Idle, walking, and angry sequences loop. Walking targets 60ms frames, fitted to
  complete strides within each entrance/exit (five cycles at 65ms per frame in a
  2.6-second walk). Frame playback and travel use the same phase timeline.
  Travel accounts for the window width, avatar size, and transparent canvas padding,
  so the character starts just off-screen rather than walking unseen for half
  the phase. Interrupted legacy walks fit complete strides to their saved duration.
  Timed walks hold the final pose until the next main-process state arrives,
  avoiding a flash back to frame one. Walking poses are aligned by their visible
  head position after decoding to compensate for sideways drift in generated
  frames; source PNGs are not modified. The eight walking images are pre-decoded
  when the renderer starts, avoiding a cold-load pause on the first entrance.
- Active-sequence images stay mounted and are decoded before playback. Frame
  changes use the browser's animation clock instead of swapping image URLs.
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

### Build

#### macOS distribution

The existing electron-vite / electron-builder pipeline builds the main process,
preload, and React renderer before packaging. The permanent application name is
**Water Assistant** and its bundle ID is **`io.github.dishamehta1995.waterassistant`**.
Keep this ID stable across future releases. The version comes from `package.json`
(currently `1.0.0`). Electron 44 requires **macOS 13 or later**.

Build on macOS with Xcode Command Line Tools installed (`xcode-select --install`).
Use `npm ci` to reproduce the locked dependencies, then:

```bash
# One universal DMG for Apple Silicon and Intel (recommended)
npm run build:mac

# Optional smaller, architecture-specific installers
npm run build:mac:arm64
npm run build:mac:x64
```

| Command           | Installer                                  | Application bundle                       |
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

**macOS 27 DMG workaround:** electron-builder's bundled `dmgbuild` helper fails
on this machine with `Unable to detach device cleanly / Resource busy`, even
though app packaging succeeds. An explicit native-folder-image command avoids
that helper; it is not an automatic or silent fallback:

```bash
# Create the universal test application without invoking the DMG helper:
npm run build:mac:unsigned -- --dir
# Package that existing application using macOS hdiutil:
npm run build:mac:dmg-native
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

The supplied Water Assistant artwork is stored as a 1024px `build/icon.png`,
a full-resolution `build/icon.icns`, a multi-size `build/icon.ico`, and the
runtime/menu-bar `resources/icon.png`. The original supplied file is not needed
to build. DMG metadata includes the product/version title and Applications
shortcut. The standard electron-builder DMG also uses a warm background and
explicit icon positions.

The package allowlist includes only `out/**`, `resources/**`, and application
metadata, plus the production dependencies electron-builder resolves.
All **40 numbered avatar frames** are explicitly imported by Vite and copied into
`out/renderer/assets/`; shared defaults/messages are compiled into the main and
renderer bundles. The runtime icon is unpacked from ASAR for native access.
User preferences remain writable under `userData`, never in the app bundle.
Source files, tests, build scripts, development dependencies, source maps,
environment files, and repository files are not shipped. The unused updater
dependency/configuration has been removed; publishing is disabled and there
are **no auto-updates**.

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

#### Other platforms

```bash
npm run build:win
npm run build:linux
```

Windows/Linux distribution remains unverified.

### Milestone limitations

- The bundled My Pet frame pack is implemented. Arbitrary avatar
  uploads, downloadable animation packs, other reminder types, and auto-updates
  remain future work.
- Native window dimensions are fixed; character size changes inside that window.
  Settings temporarily replace the pet; scheduling continues in the background.
- Workspace/full-screen visibility depends on macOS and the foreground app.
  Windows/Linux packaging and native interaction have not been verified.
- macOS bundles and a universal local-test DMG are verified. Public distribution
  still needs your Developer ID certificate and successful notarization; the
  local test installer is deliberately ad-hoc signed, not a public release.
- One transitive Windows packaging dependency (`electron-winstaller`) had its
  install script blocked by npm's existing policy during setup. It is not needed
  for the macOS development milestone; Windows packaging is not verified.

Source: [water-assistant](https://github.com/dishamehta1995/water-assistant).
