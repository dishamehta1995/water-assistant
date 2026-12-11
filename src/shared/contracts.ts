import type { AvatarContent, CustomAvatar } from './custom-avatar'

export const AVATAR_OPTIONS = [
  { id: 'my-pet', label: 'My Avatar' },
  { id: 'custom', label: 'Custom avatar' }
] as const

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
  customAvatar: CustomAvatar | null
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
  minimizeSettings: 'pet:minimize-settings',
  getLoginSettings: 'pet:get-login-settings',
  setLoginSettings: 'pet:set-login-settings',
  importAvatar: 'pet:import-avatar',
  listAvatars: 'pet:list-avatars',
  deleteAvatar: 'pet:delete-avatar',
  getAvatarContent: 'pet:get-avatar-content'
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
  minimizeSettings(): Promise<void>
  getLoginSettings(): Promise<LoginSettings>
  setLoginSettings(enabled: boolean): Promise<LoginSettings>
  importAvatar(): Promise<CustomAvatar | null>
  listAvatars(): Promise<CustomAvatar[]>
  deleteAvatar(avatar: CustomAvatar): Promise<PetSnapshot>
  getAvatarContent(avatar: CustomAvatar): Promise<AvatarContent>
  onSettingsVisibility(listener: (open: boolean) => void): () => void
}
