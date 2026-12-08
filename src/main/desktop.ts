import type { App, BrowserWindow, Rectangle } from 'electron'
import type { LoginSettings } from '../shared/contracts'

export function windowBounds(area: Rectangle, side: 'left' | 'right'): Rectangle {
  const width = Math.min(360, area.width)
  const height = Math.min(600, area.height)
  return {
    x: side === 'right' ? area.x + area.width - width : area.x,
    y: area.y + area.height - height,
    width,
    height
  }
}

export function configureFloatingWindow(
  window: Pick<BrowserWindow, 'setAlwaysOnTop' | 'setVisibleOnAllWorkspaces'>,
  platform: NodeJS.Platform
): void {
  if (platform === 'darwin') {
    window.setAlwaysOnTop(true, 'floating')
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  } else {
    window.setAlwaysOnTop(true)
  }
}

type LoginApp = Pick<App, 'isPackaged' | 'getLoginItemSettings' | 'setLoginItemSettings'>

export class LoginIntegration {
  private readonly app: LoginApp
  private readonly platform: NodeJS.Platform
  private readonly executable: string
  private readonly isolated: boolean

  constructor(app: LoginApp, platform: NodeJS.Platform, executable: string, isolated: boolean) {
    this.app = app
    this.platform = platform
    this.executable = executable
    this.isolated = isolated
  }

  private options(): Electron.LoginItemSettingsOptions {
    return this.platform === 'win32' ? { path: this.executable, args: [] } : {}
  }

  get(): LoginSettings {
    if (
      !this.app.isPackaged ||
      this.isolated ||
      (this.platform !== 'darwin' && this.platform !== 'win32')
    ) {
      return { available: false, openAtLogin: false, needsApproval: false }
    }
    const settings = this.app.getLoginItemSettings(this.options())
    return {
      available: true,
      openAtLogin: settings.openAtLogin,
      needsApproval:
        this.platform === 'darwin'
          ? settings.status === 'requires-approval'
          : settings.openAtLogin && !settings.executableWillLaunchAtLogin
    }
  }

  set(enabled: boolean): LoginSettings {
    if (!this.get().available) {
      throw new Error('Launch at login is available only in the installed macOS or Windows app.')
    }
    this.app.setLoginItemSettings({ ...this.options(), openAtLogin: enabled })
    const result = this.get()
    if (result.openAtLogin !== enabled && !(enabled && result.needsApproval)) {
      throw new Error(
        'The system did not apply launch at login. Check your system startup settings.'
      )
    }
    return result
  }
}
