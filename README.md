# Water Pet

A small, local-only desktop hydration companion. The first milestone targets macOS:
a transparent, always-on-top, draggable CSS pet with water reminders.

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
No browser or backend is needed. Drag the pet itself to move it. Transparent areas
pass mouse input through to other applications on macOS and Windows.

### Using your pet

- The first reminder appears after 45 minutes. Click the droplet control or choose
  **Remind me now** in the menu-bar tray to try one immediately.
- **I drank water!** plays drinking, then happy, then starts a fresh interval.
- **Snooze** dismisses the bubble for 10 minutes by default.
- The gear opens local settings: interval (1–1440 minutes), snooze (1–240 minutes),
  size (80–180px), reminders on/off, and optional active hours. Save to apply.
- Active hours use local time, include the start and exclude the end, and support
  overnight ranges. They are disabled by default. Overdue reminders wait until
  active hours; wake from sleep produces at most one outstanding reminder.
- Use the menu-bar tray to show the pet, open settings, or **Quit Water Pet**.
  The macOS Dock icon is intentionally hidden.

Settings are validated and atomically saved to `preferences.json` in Electron's
`userData` directory (normally `~/Library/Application Support/water-pet` on macOS).
Storage failures are reported, not silently discarded. Invalid settings prevent
startup with an error; rename the file to recover defaults.

### Architecture

- `src/main/index.ts`: floating window, tray, wake handling, and sender-checked IPC.
- `src/main/reminders.ts`: main-process wall-clock scheduler and confirmation
  lifecycle; independent of React, with an injectable clock for tests.
- `src/main/settings.ts`: local validated JSON persistence.
- `src/shared/`: settings schema/defaults and typed IPC contracts.
- `src/preload/`: only the narrow `window.waterPet` bridge; no generic IPC,
  filesystem, Node.js, or Electron API is exposed.
- `src/renderer/src/avatar/`: avatar component registry with idle, reminder,
  drinking, and happy visual states. A future PNG/frame-sequence component can
  implement the same visual contract without changing the scheduler.
- `src/renderer/src/`: pet controls, speech bubble, and compact settings popover.

The renderer is sandboxed with context isolation, no Node integration, blocked
navigation/popups, and a content security policy.

### Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

The automated tests cover reminder timing, confirmation phases, snooze, sleep/wake,
disabled reminders, active-hour boundaries, and invalid preferences.

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```

For a local, unsigned macOS application bundle:

```bash
npm run build
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --dir --publish=never
```

The bundle is written under `dist/mac-arm64` on Apple Silicon.

### Milestone limitations

- Only the built-in CSS Droplet avatar is implemented. PNG uploads, animation
  packs, other reminder types, custom messages, and auto-updates are future work.
- Preferences persist; window position, snooze, and reminder deadlines do not
  survive quitting. Restarting begins a fresh interval.
- Native window dimensions are fixed; character size changes inside that window.
  The settings popover temporarily replaces the pet, not a separate dashboard.
- Workspace/full-screen visibility depends on macOS and the foreground app.
  Windows/Linux packaging and native interaction have not been verified.
- The tray/app icons are still template artwork. macOS distribution needs your
  signing identity and notarization; this milestone does not configure either.
- One transitive Windows packaging dependency (`electron-winstaller`) had its
  install script blocked by npm's existing policy during setup. It is not needed
  for the macOS development milestone; Windows packaging is not verified.
# water-pet
