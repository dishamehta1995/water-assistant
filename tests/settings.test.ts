import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SettingsStore } from '../src/main/settings.ts'
import { DEFAULT_PREFERENCES } from '../src/shared/preferences.ts'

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
      reminder: { ...original.reminder, snoozeCount: 3 }
    })
  )
  assert.throws(() => store.load(1_800_000_000_000), /Invalid reminder state/)
  rmSync(path)
  writeFileSync(join(directory, 'preferences.json'), '{"remindersEnabled":true}')
  assert.throws(() => store.load(1_800_000_000_000), /Invalid Water Pet preferences/)
  assert.throws(() => readFileSync(path))
})
