import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { StoredPet } from '../shared/contracts'
import {
  DEFAULT_PREFERENCES,
  migratePreferences,
  validatePreferences
} from '../shared/preferences.ts'
import { initialReminder, validateReminderState } from './reminder-state.ts'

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

function validateData(value: unknown): StoredPet {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('schemaVersion' in value) ||
    value.schemaVersion !== 1 ||
    !('preferences' in value) ||
    !('reminder' in value)
  )
    throw new Error('Unsupported or invalid Water Pet data file.')
  return {
    schemaVersion: 1,
    preferences: validatePreferences(value.preferences),
    reminder: validateReminderState(value.reminder)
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
    if (current !== undefined) return validateData(current)
    const legacy = readOptionalJson(join(this.directory, 'preferences.json'))
    const preferences =
      legacy === undefined ? validatePreferences(DEFAULT_PREFERENCES) : migratePreferences(legacy)
    const data: StoredPet = {
      schemaVersion: 1,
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
