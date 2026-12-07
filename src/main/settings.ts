import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { StoredPet } from '../shared/contracts'
import {
  DEFAULT_PREFERENCES,
  migratePreferences,
  validatePreferences
} from '../shared/preferences.ts'
import { initialReminder, validateReminderState } from './reminder-state.ts'

export function resolveUserDataDirectory(
  appData: string,
  current: string,
  explicitProfile: boolean
): string {
  if (explicitProfile) return current
  for (const directory of [current, join(appData, 'water-pet'), join(appData, 'Water Pet')]) {
    for (const filename of ['water-pet.json', 'preferences.json']) {
      try {
        statSync(join(directory, filename))
        return directory
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue
        throw error
      }
    }
  }
  return current
}

function readOptionalJson(path: string): unknown {
  let contents: string
  try {
    contents = readFileSync(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined
    throw error
  }
  return JSON.parse(contents)
}

function validateData(value: unknown, migrateLegacy = false): StoredPet {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('schemaVersion' in value) ||
    (value.schemaVersion !== 2 && !(migrateLegacy && value.schemaVersion === 1)) ||
    !('preferences' in value) ||
    !('reminder' in value)
  )
    throw new Error('Unsupported or invalid Water Assistant data file.')
  const legacy = value.schemaVersion === 1
  const preferences = legacy
    ? migratePreferences(value.preferences)
    : validatePreferences(value.preferences)
  const reminder = validateReminderState(
    legacy && typeof value.reminder === 'object' && value.reminder !== null
      ? {
          ...value.reminder,
          snoozeBlocked: 'phase' in value.reminder && value.reminder.phase === 'angry'
        }
      : value.reminder
  )
  if (legacy) {
    if (
      reminder.snoozeCount > 2 ||
      (reminder.phase === 'angry' && reminder.snoozeCount !== 2) ||
      (reminder.phase === 'awaiting' && reminder.snoozeCount === 2) ||
      (reminder.outcome === 'snoozed' && reminder.snoozeCount >= 2)
    )
      throw new Error('Invalid legacy reminder state.')
    if (reminder.phase === 'angry') {
      reminder.phase = 'awaiting'
      reminder.snoozeBlocked = false
    }
  }
  if (reminder.snoozeBlocked && reminder.snoozeCount < preferences.maxSnoozes) {
    throw new Error('The persisted snooze block does not match the configured limit.')
  }
  return {
    schemaVersion: 2,
    preferences,
    reminder
  }
}

export class SettingsStore {
  private readonly directory: string
  private readonly path: string

  constructor(directory: string) {
    this.directory = directory
    this.path = join(directory, 'water-pet.json')
  }

  load(now: number): StoredPet {
    const current = readOptionalJson(this.path)
    if (current !== undefined) {
      const data = validateData(current, true)
      if (
        typeof current === 'object' &&
        current !== null &&
        'preferences' in current &&
        JSON.stringify(current) !== JSON.stringify(data)
      )
        this.save(data)
      return data
    }
    const legacy = readOptionalJson(join(this.directory, 'preferences.json'))
    const preferences =
      legacy === undefined ? validatePreferences(DEFAULT_PREFERENCES) : migratePreferences(legacy)
    const data: StoredPet = {
      schemaVersion: 2,
      preferences,
      reminder: initialReminder(preferences, now)
    }
    this.save(data)
    return data
  }

  save(data: StoredPet): void {
    const validated = validateData(data)
    mkdirSync(this.directory, { recursive: true })
    const temporaryPath = `${this.path}.tmp`
    writeFileSync(temporaryPath, `${JSON.stringify(validated, null, 2)}\n`, { mode: 0o600 })
    renameSync(temporaryPath, this.path)
  }
}
