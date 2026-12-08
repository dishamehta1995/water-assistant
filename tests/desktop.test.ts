import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configureFloatingWindow, LoginIntegration, windowBounds } from '../src/main/desktop.ts'

test('fixed corners use work-area coordinates and fit small or negative-origin displays', () => {
  const normal = { x: 0, y: 30, width: 1440, height: 830 }
  assert.deepEqual(windowBounds(normal, 'left'), { x: 0, y: 260, width: 360, height: 600 })
  assert.deepEqual(windowBounds(normal, 'right'), { x: 1080, y: 260, width: 360, height: 600 })
  const secondary = { x: -1280, y: -900, width: 1280, height: 860 }
  assert.deepEqual(windowBounds(secondary, 'right'), {
    x: -360,
    y: -640,
    width: 360,
    height: 600
  })
  const small = { x: 40, y: -100, width: 320, height: 480 }
  for (const side of ['left', 'right'] as const) {
    assert.deepEqual(windowBounds(small, side), { ...small })
  }
})

test('Windows uses normal topmost behavior and never calls macOS workspace APIs', () => {
  const calls: unknown[][] = []
  const window = {
    setAlwaysOnTop: (...args: Parameters<Electron.BrowserWindow['setAlwaysOnTop']>): void => {
      calls.push(args)
    },
    setVisibleOnAllWorkspaces: (): void => {
      throw new Error('macOS-only API called on Windows')
    }
  }
  configureFloatingWindow(window, 'win32')
  assert.deepEqual([...calls], [[true]])
  window.setVisibleOnAllWorkspaces = (...args: unknown[]): void => {
    calls.push(args)
  }
  configureFloatingWindow(window, 'darwin')
  assert.deepEqual(calls.slice(1), [
    [true, 'floating'],
    [true, { visibleOnFullScreen: true }]
  ])
})

function loginApp(): {
  app: Pick<Electron.App, 'isPackaged' | 'getLoginItemSettings' | 'setLoginItemSettings'>
  reads: (Electron.LoginItemSettingsOptions | undefined)[]
  writes: Electron.Settings[]
  state: Electron.LoginItemSettings
} {
  const state: Electron.LoginItemSettings = {
    openAtLogin: false,
    wasOpenedAtLogin: false,
    status: 'not-registered',
    executableWillLaunchAtLogin: false,
    launchItems: []
  }
  const reads: (Electron.LoginItemSettingsOptions | undefined)[] = []
  const writes: Electron.Settings[] = []
  return {
    state,
    reads,
    writes,
    app: {
      isPackaged: true,
      getLoginItemSettings: (options) => {
        reads.push(options)
        return { ...state }
      },
      setLoginItemSettings: (settings) => {
        writes.push(settings)
        state.openAtLogin = settings.openAtLogin ?? false
        state.executableWillLaunchAtLogin = state.openAtLogin
      }
    }
  }
}

test('login startup is opt-in and Windows reads and writes the installed executable with identical args', () => {
  const fake = loginApp()
  const executable =
    'C:\\Users\\Disha Mehta\\AppData\\Local\\Programs\\Water Assistant\\water-assistant.exe'
  const login = new LoginIntegration(fake.app, 'win32', executable, false)
  assert.deepEqual(login.get(), { available: true, openAtLogin: false, needsApproval: false })
  assert.equal(fake.writes.length, 0)
  assert.equal(login.set(true).openAtLogin, true)
  assert.equal(login.set(false).openAtLogin, false)
  assert.deepEqual(fake.writes, [
    { path: executable, args: [], openAtLogin: true },
    { path: executable, args: [], openAtLogin: false }
  ])
  assert(
    fake.reads.every(
      (options) => JSON.stringify(options) === JSON.stringify({ path: executable, args: [] })
    )
  )
  fake.state.openAtLogin = true
  fake.state.executableWillLaunchAtLogin = false
  assert.equal(login.get().needsApproval, true)
})

test('macOS login settings do not receive Windows paths and show approval requirements or write failures', () => {
  const fake = loginApp()
  const login = new LoginIntegration(fake.app, 'darwin', '/Applications/Water Assistant.app', false)
  login.set(true)
  assert.deepEqual(fake.writes, [{ openAtLogin: true }])
  assert(fake.reads.every((options) => JSON.stringify(options) === '{}'))
  fake.state.status = 'requires-approval'
  assert.equal(login.get().needsApproval, true)
  fake.app.setLoginItemSettings = (): void => {
    throw new Error('Permission denied')
  }
  assert.throws(() => login.set(false), /Permission denied/)
  fake.app.setLoginItemSettings = (): void => {}
  assert.throws(() => login.set(false), /system did not apply/)
})

test('development, isolated profiles and unsupported OSes never read or write system login settings', () => {
  for (const mode of ['development', 'isolated', 'linux'] as const) {
    const fake = loginApp()
    const login = new LoginIntegration(
      { ...fake.app, isPackaged: mode !== 'development' },
      mode === 'linux' ? 'linux' : 'darwin',
      '/test',
      mode === 'isolated'
    )
    assert.equal(login.get().available, false)
    assert.throws(() => login.set(true), /installed macOS or Windows app/)
    assert.deepEqual(fake.reads, [])
    assert.deepEqual(fake.writes, [])
  }
})
