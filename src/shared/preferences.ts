import type { Preferences } from './contracts'
import { AVATAR_OPTIONS, MAX_SNOOZES } from './contracts.ts'
import { validateCustomAvatar } from './custom-avatar.ts'

export const DEFAULT_PREFERENCES: Preferences = {
  reminderIntervalMinutes: 45,
  snoozeMinutes: 10,
  maxSnoozes: 3,
  characterSize: 120,
  remindersEnabled: true,
  activeHours: { enabled: false, start: '09:00', end: '18:00' },
  selectedAvatar: 'my-pet',
  customAvatar: null,
  activeDays: [0, 1, 2, 3, 4, 5, 6],
  screenPosition: { side: 'right', x: null, y: null },
  messages: {
    first: 'Hey, time to hydrate!',
    second: "It's been {snoozeMinutes} minutes. Hydrate now!",
    third: "You've snoozed me twice already!",
    limitExceeded: 'You already sent me away multiple times. Not again.',
    snoozed: "Okay, I'll be back!",
    confirmed: 'Yay! Good job!'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function integer(value: unknown, min: number, max: number, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number between ${min} and ${max}.`)
  }
  return value
}

export function validatePreferences(value: unknown): Preferences {
  if (
    !isRecord(value) ||
    !isRecord(value.activeHours) ||
    !isRecord(value.screenPosition) ||
    !isRecord(value.messages)
  ) {
    throw new Error('Invalid Water Assistant preferences.')
  }
  const hours = value.activeHours
  const position = value.screenPosition
  const messages = value.messages
  const selectedAvatar = value.selectedAvatar === 'droplet' ? 'my-pet' : value.selectedAvatar
  const avatar = AVATAR_OPTIONS.find((option) => option.id === selectedAvatar)
  const customAvatar = validateCustomAvatar(value.customAvatar)
  if (selectedAvatar === 'custom' && !customAvatar) {
    throw new Error('Upload a custom avatar before selecting it.')
  }
  if (
    typeof value.remindersEnabled !== 'boolean' ||
    typeof hours.enabled !== 'boolean' ||
    typeof hours.start !== 'string' ||
    typeof hours.end !== 'string' ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(hours.start) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(hours.end) ||
    (hours.enabled && hours.start === hours.end) ||
    !avatar
  ) {
    throw new Error('Choose a supported avatar and valid, distinct active-hour times.')
  }
  if (
    !Array.isArray(value.activeDays) ||
    value.activeDays.length === 0 ||
    value.activeDays.length > 7 ||
    !value.activeDays.every(
      (day: unknown) => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6
    ) ||
    new Set(value.activeDays).size !== value.activeDays.length
  )
    throw new Error('Choose at least one active day, without duplicates.')
  if (
    (position.side !== 'left' && position.side !== 'right') ||
    (position.x === null) !== (position.y === null)
  )
    throw new Error('Choose a valid screen position.')
  if (position.x !== null) integer(position.x, -100_000, 100_000, 'Horizontal position')
  if (position.y !== null) integer(position.y, -100_000, 100_000, 'Vertical position')
  const message = (key: keyof Preferences['messages']): string => {
    const text = messages[key]
    if (typeof text !== 'string' || text.trim().length === 0 || text.length > 160) {
      throw new Error(`The ${key} message must contain 1–160 characters.`)
    }
    return text.trim()
  }
  return {
    reminderIntervalMinutes: integer(value.reminderIntervalMinutes, 1, 1440, 'Reminder interval'),
    snoozeMinutes: integer(value.snoozeMinutes, 1, 240, 'Snooze duration'),
    maxSnoozes: integer(value.maxSnoozes, 0, MAX_SNOOZES, 'Allowed snoozes'),
    characterSize: integer(value.characterSize, 80, 180, 'Character size'),
    remindersEnabled: value.remindersEnabled,
    activeHours: { enabled: hours.enabled, start: hours.start, end: hours.end },
    selectedAvatar: avatar.id,
    customAvatar,
    activeDays: [...value.activeDays],
    screenPosition: {
      side: position.side,
      x: null,
      y: null
    },
    messages: {
      first: message('first'),
      second: message('second'),
      third: message('third'),
      limitExceeded: message('limitExceeded'),
      snoozed: message('snoozed'),
      confirmed: message('confirmed')
    }
  }
}

export function migratePreferences(value: unknown): Preferences {
  if (!isRecord(value)) throw new Error('Invalid legacy preferences.')
  return validatePreferences({
    ...value,
    maxSnoozes: value.maxSnoozes === undefined ? DEFAULT_PREFERENCES.maxSnoozes : value.maxSnoozes,
    activeDays: value.activeDays === undefined ? DEFAULT_PREFERENCES.activeDays : value.activeDays,
    screenPosition:
      value.screenPosition === undefined
        ? DEFAULT_PREFERENCES.screenPosition
        : value.screenPosition,
    messages:
      value.messages === undefined
        ? DEFAULT_PREFERENCES.messages
        : isRecord(value.messages)
          ? {
              ...value.messages,
              limitExceeded:
                value.messages.limitExceeded === undefined
                  ? DEFAULT_PREFERENCES.messages.limitExceeded
                  : value.messages.limitExceeded
            }
          : value.messages
  })
}
