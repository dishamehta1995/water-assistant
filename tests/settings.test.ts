import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveUserDataDirectory, SettingsStore } from '../src/main/settings.ts'
import { DEFAULT_PREFERENCES } from '../src/shared/preferences.ts'
import { initialReminder } from '../src/main/reminder-state.ts'

test('renaming preserves old data, prefers new saved data and never redirects explicit profiles', (t) => {
  const appData = mkdtempSync(join(tmpdir(), 'water-assistant-rename-'))
  t.after(() => rmSync(appData, { recursive: true, force: true }))
  const current = join(appData, 'Water Assistant')
  for (const name of ['water-pet', 'Water Pet']) {
    const legacy = join(appData, name)
    const data = new SettingsStore(legacy).load(1_800_000_000_000)
    assert.equal(resolveUserDataDirectory(appData, current, false), legacy)
    assert.deepEqual(
      new SettingsStore(resolveUserDataDirectory(appData, current, false)).load(1_900_000_000_000),
      data
    )
    assert.equal(resolveUserDataDirectory(appData, current, true), current)
    const newer = new SettingsStore(current).load(1_900_000_000_000)
    assert.equal(resolveUserDataDirectory(appData, current, false), current)
    assert.deepEqual(new SettingsStore(current).load(2_000_000_000_000), newer)
    rmSync(current, { recursive: true })
    rmSync(legacy, { recursive: true })
  }
})

test('migrates existing preferences without overwriting the legacy file and persists initial deadline', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'water-pet-store-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const legacy = {
    reminderIntervalMinutes: 60,
    snoozeMinutes: 10,
    characterSize: 150,
    remindersEnabled: true,
    activeHours: { enabled: false, start: '09:00', end: '18:00' },
    selectedAvatar: 'droplet'
  }
  const legacyText = JSON.stringify(legacy)
  writeFileSync(join(directory, 'preferences.json'), legacyText)
  const store = new SettingsStore(directory)
  const data = store.load(1_800_000_000_000)
  assert.equal(data.preferences.reminderIntervalMinutes, 60)
  assert.equal(data.preferences.characterSize, 150)
  assert.equal(data.preferences.selectedAvatar, 'my-pet')
  assert.deepEqual(data.preferences.activeDays, DEFAULT_PREFERENCES.activeDays)
  assert.equal(data.reminder.nextReminderAt, 1_800_000_000_000 + 60 * 60_000)
  assert.equal(readFileSync(join(directory, 'preferences.json'), 'utf8'), legacyText)
  assert.deepEqual(new SettingsStore(directory).load(1_900_000_000_000), data)
})

test('failed atomic save leaves the previous complete settings and reminder record intact', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'water-pet-store-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const store = new SettingsStore(directory)
  const original = store.load(1_800_000_000_000)
  mkdirSync(join(directory, 'water-pet.json.tmp'))
  assert.throws(() =>
    store.save({
      ...original,
      preferences: { ...original.preferences, characterSize: 180 }
    })
  )
  assert.deepEqual(store.load(1_900_000_000_000), original)
})

test('corrupt persisted state and malformed legacy preferences fail explicitly instead of resetting', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'water-pet-store-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'water-pet.json')
  const store = new SettingsStore(directory)
  const original = store.load(1_800_000_000_000)
  writeFileSync(
    path,
    JSON.stringify({
      ...original,
      reminder: { ...original.reminder, snoozeCount: -1 }
    })
  )
  assert.throws(() => store.load(1_800_000_000_000), /Invalid reminder state/)
  rmSync(path)
  writeFileSync(join(directory, 'preferences.json'), '{"remindersEnabled":true}')
  assert.throws(() => store.load(1_800_000_000_000), /Invalid Water Assistant preferences/)
  assert.throws(() => readFileSync(path))
})

test('version-one data migrates counts, deadlines and custom messages without premature blocking', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'water-pet-store-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const path = join(directory, 'water-pet.json')
  const now = 1_800_000_000_000
  for (const phase of ['hidden', 'angry'] as const) {
    const reminder = initialReminder(DEFAULT_PREFERENCES, now)
    const legacy = {
      schemaVersion: 1,
      preferences: {
        ...DEFAULT_PREFERENCES,
        maxSnoozes: undefined,
        messages: {
          ...DEFAULT_PREFERENCES.messages,
          third: 'My custom third-snooze message',
          limitExceeded: undefined
        }
      },
      reminder: {
        ...reminder,
        phase,
        snoozeCount: 2,
        snoozeBlocked: undefined,
        nextReminderAt: phase === 'hidden' ? reminder.nextReminderAt : null
      }
    }
    writeFileSync(path, JSON.stringify(legacy))
    const migrated = new SettingsStore(directory).load(now + 60_000)
    assert.equal(migrated.schemaVersion, 2)
    assert.equal(migrated.preferences.maxSnoozes, 3)
    assert.equal(migrated.preferences.messages.third, 'My custom third-snooze message')
    assert.equal(
      migrated.preferences.messages.limitExceeded,
      DEFAULT_PREFERENCES.messages.limitExceeded
    )
    assert.equal(migrated.reminder.snoozeCount, 2)
    assert.equal(migrated.reminder.snoozeBlocked, false)
    assert.equal(migrated.reminder.phase, phase === 'angry' ? 'awaiting' : 'hidden')
    assert.equal(migrated.reminder.phaseStartedAt, now)
    assert.equal(migrated.reminder.nextReminderAt, legacy.reminder.nextReminderAt)
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), migrated)
    assert.deepEqual(new SettingsStore(directory).load(now + 120_000), migrated)
  }
})

test('version-two storage retains a refused snooze and rejects incompatible blocked state', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'water-pet-store-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const store = new SettingsStore(directory)
  const original = store.load(1_800_000_000_000)
  const blocked = {
    ...original,
    reminder: {
      ...original.reminder,
      phase: 'angry' as const,
      snoozeCount: 3,
      snoozeBlocked: true,
      nextReminderAt: null
    }
  }
  store.save(blocked)
  const retired = {
    ...blocked,
    preferences: {
      ...blocked.preferences,
      selectedAvatar: 'droplet',
      screenPosition: { side: 'left', x: 321, y: 456 }
    }
  }
  const path = join(directory, 'water-pet.json')
  writeFileSync(path, JSON.stringify(retired))
  const migrated = store.load(1_800_000_000_100)
  assert.deepEqual(migrated.reminder, blocked.reminder)
  assert.equal(migrated.preferences.selectedAvatar, 'my-pet')
  assert.deepEqual(migrated.preferences.screenPosition, { side: 'left', x: null, y: null })
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), migrated)
  store.save(blocked)
  assert.deepEqual(store.load(1_800_000_000_100), blocked)
  assert.throws(
    () => store.save({ ...blocked, preferences: { ...blocked.preferences, maxSnoozes: 4 } }),
    /snooze block/
  )
})
