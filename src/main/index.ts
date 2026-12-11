import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  screen,
  Tray
} from 'electron'
import { join } from 'node:path'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import windowsIcon from '../../resources/icon.ico?asset'
import { IPC } from '../shared/contracts'
import type { PetSnapshot, Preferences } from '../shared/contracts'
import { ReminderEngine } from './reminders'
import { resolveUserDataDirectory, SettingsStore } from './settings'
import { configureFloatingWindow, LoginIntegration, windowBounds } from './desktop'
import { AvatarStore } from './avatars'
import { validatePreferences } from '../shared/preferences'
import { validateCustomAvatar } from '../shared/custom-avatar'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let engine: ReminderEngine | undefined
let settingsOpen = false
let settingsMinimized = false
let avatarPickerOpen = false
let windowReady = false
let quitting = false
let pointerInteractive = false

function syncPointerEvents(): void {
  mainWindow?.setIgnoreMouseEvents(!settingsOpen && !pointerInteractive, {
    forward: true
  })
}

function reportError(error: unknown): void {
  console.error('[Water Assistant]', error)
  dialog.showErrorBox('Water Assistant', error instanceof Error ? error.message : String(error))
}

function syncVisibility(snapshot = engine?.getSnapshot()): void {
  if (!snapshot) return
  const visible =
    !avatarPickerOpen &&
    !settingsMinimized &&
    (settingsOpen || snapshot.reminder.phase !== 'hidden')
  if (!mainWindow && visible) createWindow()
  if (!mainWindow || !windowReady) return
  if (settingsMinimized && !avatarPickerOpen) return
  if (visible) {
    if (!mainWindow.isVisible()) mainWindow.showInactive()
  } else {
    pointerInteractive = false
    syncPointerEvents()
    mainWindow.hide()
  }
}

function broadcast(snapshot: PetSnapshot): void {
  syncVisibility(snapshot)
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.changed, snapshot)
  }
}

function keepOnScreen(): void {
  if (!mainWindow) return
  if (!engine) return
  const next = positionFor(engine.getSnapshot().preferences)
  const bounds = mainWindow.getBounds()
  if (
    next.x !== bounds.x ||
    next.y !== bounds.y ||
    next.width !== bounds.width ||
    next.height !== bounds.height
  )
    mainWindow.setBounds(next)
}

function positionFor(preferences: Preferences): Electron.Rectangle {
  return windowBounds(screen.getPrimaryDisplay().workArea, preferences.screenPosition.side)
}

function createWindow(): void {
  if (!engine) throw new Error('Water Assistant services must start before its window.')
  const window = new BrowserWindow({
    ...positionFor(engine.getSnapshot().preferences),
    icon: process.platform === 'win32' ? windowsIcon : icon,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    minimizable: true,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  })
  mainWindow = window
  windowReady = false
  keepOnScreen()
  configureFloatingWindow(window, process.platform)
  window.setIgnoreMouseEvents(true, { forward: true })
  window.once('ready-to-show', () => {
    windowReady = true
    syncVisibility()
  })
  window.on('moved', keepOnScreen)
  window.on('minimize', () => {
    settingsMinimized = settingsOpen
  })
  window.on('restore', () => {
    settingsMinimized = false
    syncVisibility()
  })
  window.on('close', (event) => {
    if (!quitting) {
      event.preventDefault()
      setSettingsOpen(false)
    }
  })
  window.on('closed', () => {
    mainWindow = null
    windowReady = false
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  window.webContents.on('render-process-gone', (_event, details) => {
    reportError(new Error(`Pet renderer stopped: ${details.reason}. Restart Water Assistant.`))
  })
  const loading =
    is.dev && process.env['ELECTRON_RENDERER_URL']
      ? window.loadURL(process.env['ELECTRON_RENDERER_URL'])
      : window.loadFile(join(__dirname, '../renderer/index.html'))
  void loading.catch(reportError)
}

function setSettingsOpen(open: boolean): void {
  settingsOpen = open
  settingsMinimized = false
  pointerInteractive = false
  syncVisibility()
  if (!mainWindow) return
  mainWindow.setSkipTaskbar(!open)
  if (process.platform === 'darwin') {
    if (open) void app.dock?.show().catch(reportError)
    else app.dock?.hide()
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  syncPointerEvents()
  if (open && !avatarPickerOpen) {
    mainWindow.show()
    keepOnScreen()
  }
  if (windowReady) mainWindow.webContents.send(IPC.settingsVisibility, open)
}

try {
  const current = app.getPath('userData')
  const compatible = resolveUserDataDirectory(
    app.getPath('appData'),
    current,
    app.commandLine.hasSwitch('user-data-dir')
  )
  if (compatible !== current) app.setPath('userData', compatible)
} catch (error) {
  reportError(error)
  app.exit(1)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => setSettingsOpen(true))
  app
    .whenReady()
    .then(() => {
      electronApp.setAppUserModelId('io.github.dishamehta1995.waterassistant')
      app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
      const store = new SettingsStore(app.getPath('userData'))
      const avatars = new AvatarStore(app.getPath('userData'), (data) => {
        const image = nativeImage.createFromBuffer(data)
        if (image.isEmpty()) throw new Error('An avatar frame could not be decoded as a PNG image.')
        return image.getSize()
      })
      engine = new ReminderEngine(store.load(Date.now()), {
        persist: (data) => store.save(data),
        onChange: broadcast,
        onError: reportError
      })
      const reminderEngine = engine
      const login = new LoginIntegration(
        app,
        process.platform,
        process.execPath,
        app.commandLine.hasSwitch('user-data-dir')
      )

      function trusted(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): void {
        if (
          !mainWindow ||
          event.sender !== mainWindow.webContents ||
          event.senderFrame !== mainWindow.webContents.mainFrame
        )
          throw new Error('Untrusted Water Assistant IPC request.')
      }

      function handle<T>(channel: string, action: (value: unknown) => T): void {
        ipcMain.handle(channel, async (event, value: unknown) => {
          try {
            trusted(event)
            return await action(value)
          } catch (error) {
            console.error(`[Water Assistant] ${channel}`, error)
            throw error
          }
        })
      }

      handle(IPC.snapshot, () => {
        mainWindow?.webContents.send(IPC.settingsVisibility, settingsOpen)
        return reminderEngine.getSnapshot()
      })
      handle(IPC.savePreferences, async (value) => {
        const validated = validatePreferences(value)
        if (validated.customAvatar) await avatars.load(validated.customAvatar)
        const previous = reminderEngine.getSnapshot().preferences.screenPosition
        reminderEngine.updatePreferences(validated)
        const preferences = reminderEngine.getSnapshot().preferences
        if (JSON.stringify(previous) !== JSON.stringify(preferences.screenPosition)) {
          keepOnScreen()
        }
        return reminderEngine.getSnapshot()
      })
      handle(IPC.drink, (id) => {
        reminderEngine.drink(id)
        return reminderEngine.getSnapshot()
      })
      handle(IPC.snooze, (id) => {
        reminderEngine.snooze(id)
        return reminderEngine.getSnapshot()
      })
      handle(IPC.remindNow, () => {
        reminderEngine.remindNow()
        return reminderEngine.getSnapshot()
      })
      handle(IPC.setSettingsOpen, (value) => {
        if (typeof value !== 'boolean') throw new Error('Invalid settings visibility.')
        setSettingsOpen(value)
      })
      handle(IPC.minimizeSettings, () => {
        if (!settingsOpen || !mainWindow) throw new Error('Open Settings before minimizing it.')
        settingsMinimized = true
        mainWindow.minimize()
      })
      handle(IPC.getLoginSettings, () => login.get())
      handle(IPC.importAvatar, async () => {
        if (!settingsOpen || !mainWindow)
          throw new Error('Open Settings to upload a custom avatar.')
        if (avatarPickerOpen) throw new Error('The avatar file picker is already open.')
        avatarPickerOpen = true
        try {
          syncVisibility()
          // A parent makes this a fixed macOS sheet anchored to the corner-sized pet window.
          const result = await dialog.showOpenDialog({
            title: 'Choose an 8-column, 6-row avatar sprite sheet',
            properties: ['openFile'],
            filters: [{ name: 'PNG sprite sheet', extensions: ['png'] }]
          })
          if (result.canceled) return null
          if (!result.filePaths[0]) throw new Error('No avatar was selected.')
          return await avatars.importSpriteSheet(result.filePaths[0])
        } finally {
          avatarPickerOpen = false
          syncVisibility()
          if (settingsOpen && !settingsMinimized && windowReady) mainWindow?.show()
        }
      })
      handle(IPC.getAvatarContent, (value) => avatars.load(value))
      handle(IPC.listAvatars, () =>
        avatars.list(reminderEngine.getSnapshot().preferences.customAvatar)
      )
      handle(IPC.deleteAvatar, async (value) => {
        if (!settingsOpen) throw new Error('Open Settings to delete a custom avatar.')
        const avatar = validateCustomAvatar(value)
        if (!avatar) throw new Error('No custom avatar was selected.')
        const preferences = reminderEngine.getSnapshot().preferences
        if (preferences.customAvatar?.id === avatar.id) {
          // Persist the fallback before removing the file so restarts cannot select a deleted avatar.
          reminderEngine.updatePreferences({
            ...preferences,
            selectedAvatar: 'my-pet',
            customAvatar: null
          })
        }
        await avatars.delete(avatar)
        return reminderEngine.getSnapshot()
      })
      handle(IPC.setLoginSettings, (value) => {
        if (!settingsOpen || typeof value !== 'boolean') {
          throw new Error('Open Settings to change launch at login.')
        }
        return login.set(value)
      })
      ipcMain.on(IPC.interactive, (event, value: unknown) => {
        try {
          trusted(event)
          if (typeof value !== 'boolean') throw new Error('Invalid pointer interaction request.')
          const next =
            value && (settingsOpen || reminderEngine.getSnapshot().reminder.phase !== 'hidden')
          if (pointerInteractive !== next) {
            pointerInteractive = next
            syncPointerEvents()
          }
        } catch (error) {
          console.error('[Water Assistant] Pointer interaction failed', error)
        }
      })
      createWindow()
      reminderEngine.start()
      const trayIcon =
        process.platform === 'win32'
          ? windowsIcon
          : nativeImage.createFromPath(icon).resize({ width: 18, height: 18 })
      tray = new Tray(trayIcon)
      tray.setToolTip('Water Assistant')
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: 'Settings…', click: () => setSettingsOpen(true) },
          {
            label: 'Remind me now',
            click: () => {
              try {
                reminderEngine.remindNow()
                setSettingsOpen(false)
              } catch (error) {
                reportError(error)
              }
            }
          },
          { type: 'separator' },
          { label: 'Quit Water Assistant', click: () => app.quit() }
        ])
      )
      tray.on('click', () => setSettingsOpen(true))
      if (process.platform === 'darwin') app.dock?.hide()
      powerMonitor.on('resume', () => {
        try {
          reminderEngine.resume()
          keepOnScreen()
        } catch (error) {
          reportError(error)
        }
      })
      screen.on('display-metrics-changed', keepOnScreen)
      screen.on('display-added', keepOnScreen)
      screen.on('display-removed', keepOnScreen)
      if (settingsOpen) setSettingsOpen(true)
    })
    .catch((error: unknown) => {
      reportError(error)
      app.quit()
    })
}

app.on('activate', () => setSettingsOpen(true))
// Keep the tray and scheduler alive even if the native window is destroyed.
app.on('window-all-closed', () => {})

app.on('before-quit', () => {
  quitting = true
  engine?.dispose()
  tray?.destroy()
})
