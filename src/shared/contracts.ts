export const AVATAR_OPTIONS = [{ id: 'my-pet', label: 'My Pet' }] as const

export type AvatarId = (typeof AVATAR_OPTIONS)[number]['id']

export const MAX_SNOOZES = 100

export interface Preferences {
  reminderIntervalMinutes: number
  snoozeMinutes: number
  maxSnoozes: number
  characterSize: number
  remindersEnabled: boolean
  activeHours: {
    enabled: boolean
    start: string
    end: string
  }
  selectedAvatar: AvatarId
  activeDays: number[]
  screenPosition: {
    side: 'left' | 'right'
    x: number | null
    y: number | null
  }
  messages: {
    first: string
    second: string
    third: string
    limitExceeded: string
    snoozed: string
    confirmed: string
  }
}

export type ReminderPhase =
  | 'hidden'
  | 'entering'
  | 'waving'
  | 'awaiting'
  | 'angry'
  | 'acknowledging'
  | 'celebrating'
  | 'leaving'

export interface ReminderState {
  phase: ReminderPhase
  reminderId: number
  snoozeCount: number
  snoozeBlocked: boolean
  snoozeDurationMinutes: number
  phaseStartedAt: number
  transitionAt: number | null
  nextReminderAt: number | null
  outcome: 'confirmed' | 'snoozed' | null
}

export interface StoredPet {
  schemaVersion: 2
  preferences: Preferences
  reminder: ReminderState
}

export interface PetSnapshot {
  revision: number
  preferences: Preferences
  reminder: ReminderState
}

export interface LoginSettings {
  available: boolean
  openAtLogin: boolean
  needsApproval: boolean
}

export const IPC = {
  snapshot: 'pet:snapshot',
  changed: 'pet:changed',
  savePreferences: 'pet:save-preferences',
  drink: 'pet:drink',
  snooze: 'pet:snooze',
  remindNow: 'pet:remind-now',
  interactive: 'pet:interactive',
  settingsVisibility: 'pet:settings-visibility',
  setSettingsOpen: 'pet:set-settings-open',
  getLoginSettings: 'pet:get-login-settings',
  setLoginSettings: 'pet:set-login-settings'
} as const

export interface WaterAssistantAPI {
  getSnapshot(): Promise<PetSnapshot>
  savePreferences(preferences: Preferences): Promise<PetSnapshot>
  drink(reminderId: number): Promise<PetSnapshot>
  snooze(reminderId: number): Promise<PetSnapshot>
  remindNow(): Promise<PetSnapshot>
  setInteractive(interactive: boolean): void
  onSnapshot(listener: (snapshot: PetSnapshot) => void): () => void
  setSettingsOpen(open: boolean): Promise<void>
  getLoginSettings(): Promise<LoginSettings>
  setLoginSettings(enabled: boolean): Promise<LoginSettings>
  onSettingsVisibility(listener: (open: boolean) => void): () => void
}
