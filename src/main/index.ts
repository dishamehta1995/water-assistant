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
import { IPC } from '../shared/contracts'
import type { PetSnapshot, Preferences } from '../shared/contracts'
import { ReminderEngine } from './reminders'
import { SettingsStore } from './settings'

const WINDOW_WIDTH = 360
const WINDOW_HEIGHT = 600
let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let engine: ReminderEngine | undefined
let settingsOpen = false
let windowReady = false
let quitting = false
let positionTimer: ReturnType<typeof setTimeout> | undefined

function reportError(error: unknown): void {
  console.error('[Water Pet]', error)
  dialog.showErrorBox('Water Pet', error instanceof Error ? error.message : String(error))
}

function syncVisibility(snapshot = engine?.getSnapshot()): void {
  if (!snapshot) return
  const visible = settingsOpen || snapshot.reminder.phase !== 'hidden'
  if (!mainWindow && visible) createWindow()
  if (!mainWindow || !windowReady) return
  if (visible) {
    if (!mainWindow.isVisible()) mainWindow.showInactive()
  } else {
    mainWindow.setIgnoreMouseEvents(true, { forward: true })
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
  const bounds = mainWindow.getBounds()
  const area = screen.getDisplayMatching(bounds).workArea
  const x = Math.round(Math.max(area.x, Math.min(bounds.x, area.x + area.width - bounds.width)))
  const y = Math.round(Math.max(area.y, Math.min(bounds.y, area.y + area.height - bounds.height)))
  if (x !== bounds.x || y !== bounds.y) mainWindow.setPosition(x, y)
}

function positionFor(preferences: Preferences): { x: number; y: number } {
  const { x, y, side } = preferences.screenPosition
  if (x !== null && y !== null) return { x, y }
  const area = screen.getPrimaryDisplay().workArea
  return {
    x: side === 'right' ? area.x + area.width - WINDOW_WIDTH : area.x,
    y: area.y + area.height - WINDOW_HEIGHT
  }
}

function savePosition(): void {
  clearTimeout(positionTimer)
  positionTimer = setTimeout(() => {
    if (!engine || !mainWindow || quitting) return
    try {
      const { x, y } = mainWindow.getBounds()
      const preferences = engine.getSnapshot().preferences
      if (preferences.screenPosition.x === x && preferences.screenPosition.y === y) return
      engine.updatePreferences({
        ...preferences,
        screenPosition: { ...preferences.screenPosition, x, y }
      })
    } catch (error) {
      reportError(error)
    }
  }, 200)
}

function createWindow(): void {
  if (!engine) throw new Error('Water Pet services must start before its window.')
  const window = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    ...positionFor(engine.getSnapshot().preferences),
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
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
  window.setAlwaysOnTop(true, 'floating')
  if (process.platform === 'darwin') {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }
  window.setIgnoreMouseEvents(true, { forward: true })
  window.once('ready-to-show', () => {
    windowReady = true
    syncVisibility()
  })
  window.on('moved', () => {
    keepOnScreen()
    savePosition()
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
    reportError(new Error(`Pet renderer stopped: ${details.reason}. Restart Water Pet.`))
  })
  const loading =
    is.dev && process.env['ELECTRON_RENDERER_URL']
      ? window.loadURL(process.env['ELECTRON_RENDERER_URL'])
      : window.loadFile(join(__dirname, '../renderer/index.html'))
  void loading.catch(reportError)
}

function setSettingsOpen(open: boolean): void {
  settingsOpen = open
  syncVisibility()
  if (!mainWindow) return
  if (open) {
    mainWindow.setIgnoreMouseEvents(false)
    mainWindow.show()
    keepOnScreen()
  }
  if (windowReady) mainWindow.webContents.send(IPC.settingsVisibility, open)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => setSettingsOpen(true))
  app
    .whenReady()
    .then(() => {
      electronApp.setAppUserModelId('com.waterpet.app')
      app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))
      const store = new SettingsStore(app.getPath('userData'))
      engine = new ReminderEngine(store.load(Date.now()), {
        persist: (data) => store.save(data),
        onChange: broadcast,
        onError: reportError
      })
      const reminderEngine = engine

      function trusted(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): void {
        if (
          !mainWindow ||
          event.sender !== mainWindow.webContents ||
          event.senderFrame !== mainWindow.webContents.mainFrame
        )
          throw new Error('Untrusted Water Pet IPC request.')
      }

      function handle<T>(channel: string, action: (value: unknown) => T): void {
        ipcMain.handle(channel, (event, value: unknown) => {
          try {
            trusted(event)
            return action(value)
          } catch (error) {
            console.error(`[Water Pet] ${channel}`, error)
            throw error
          }
        })
      }

      handle(IPC.snapshot, () => {
        mainWindow?.webContents.send(IPC.settingsVisibility, settingsOpen)
        return reminderEngine.getSnapshot()
      })
      handle(IPC.savePreferences, (value) => {
        const previous = reminderEngine.getSnapshot().preferences.screenPosition
        reminderEngine.updatePreferences(value)
        const preferences = reminderEngine.getSnapshot().preferences
        if (JSON.stringify(previous) !== JSON.stringify(preferences.screenPosition)) {
          const { x, y } = positionFor(preferences)
          mainWindow?.setPosition(x, y)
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
      ipcMain.on(IPC.interactive, (event, value: unknown) => {
        try {
          trusted(event)
          if (typeof value !== 'boolean') throw new Error('Invalid pointer interaction request.')
          mainWindow?.setIgnoreMouseEvents(!value && !settingsOpen, { forward: true })
        } catch (error) {
          console.error('[Water Pet] Pointer interaction failed', error)
        }
      })
      createWindow()
      reminderEngine.start()
      const trayIcon = nativeImage.createFromPath(icon).resize({ width: 18, height: 18 })
      trayIcon.setTemplateImage(true)
      tray = new Tray(trayIcon)
      tray.setToolTip('Water Pet')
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
          { label: 'Quit Water Pet', click: () => app.quit() }
        ])
      )
      tray.on('click', () => setSettingsOpen(true))
      if (process.platform === 'darwin') app.dock?.hide()
      powerMonitor.on('resume', () => {
        try {
          reminderEngine.resume()
        } catch (error) {
          reportError(error)
        }
      })
      screen.on('display-metrics-changed', keepOnScreen)
      screen.on('display-removed', keepOnScreen)
      if (settingsOpen) setSettingsOpen(true)
    })
    .catch((error: unknown) => {
      reportError(error)
      app.quit()
    })
}

app.on('before-quit', () => {
  quitting = true
  clearTimeout(positionTimer)
  engine?.dispose()
  tray?.destroy()
})
