import type { PetSnapshot, Preferences, ReminderState, StoredPet } from '../shared/contracts'
import { validatePreferences } from '../shared/preferences.ts'
import { actOnReminder, advanceReminder } from './reminder-state.ts'

export interface SchedulerClock {
  now(): number
  schedule(callback: () => void, delay: number): () => void
}

interface SchedulerServices {
  persist(data: StoredPet): void
  onChange(snapshot: PetSnapshot): void
  onError(error: unknown): void
}

const systemClock: SchedulerClock = {
  now: () => Date.now(),
  schedule: (callback, delay) => {
    const timer = setTimeout(callback, delay)
    return () => clearTimeout(timer)
  }
}

export function isWithinActiveSchedule(preferences: Preferences, timestamp: number): boolean {
  const date = new Date(timestamp)
  let day = date.getDay()
  if (!preferences.activeHours.enabled) return preferences.activeDays.includes(day)
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  const { start, end } = preferences.activeHours
  const inHours = start < end ? time >= start && time < end : time >= start || time < end
  // An overnight range belongs to its starting day, including after midnight.
  if (start > end && time < end) day = (day + 6) % 7
  return inHours && preferences.activeDays.includes(day)
}

export class ReminderEngine {
  private data: StoredPet
  private revision = 0
  private cancelTimer?: () => void
  private disposed = false
  private readonly services: SchedulerServices
  private readonly clock: SchedulerClock

  constructor(data: StoredPet, services: SchedulerServices, clock: SchedulerClock = systemClock) {
    this.data = structuredClone(data)
    this.services = services
    this.clock = clock
  }

  start(): void {
    this.reconcile()
  }

  getSnapshot(): PetSnapshot {
    return {
      revision: this.revision,
      preferences: structuredClone(this.data.preferences),
      reminder: structuredClone(this.data.reminder)
    }
  }

  updatePreferences(value: unknown): void {
    const preferences = validatePreferences(value)
    if (JSON.stringify(preferences) === JSON.stringify(this.data.preferences)) return
    let reminder = this.data.reminder
    if (
      reminder.phase === 'hidden' &&
      reminder.snoozeCount === 0 &&
      preferences.reminderIntervalMinutes !== this.data.preferences.reminderIntervalMinutes
    ) {
      reminder = {
        ...reminder,
        nextReminderAt: this.clock.now() + preferences.reminderIntervalMinutes * 60_000
      }
    }
    reminder = advanceReminder(reminder, preferences, this.clock.now(), this.eligible(preferences))
    this.commit(reminder, preferences)
    this.arm()
  }

  remindNow(): void {
    this.reconcile()
    if (!this.eligible()) throw new Error('Enable reminders and use an active day and time.')
    if (this.data.reminder.phase !== 'hidden') throw new Error('A reminder is already in progress.')
    const reminder = advanceReminder(
      { ...this.data.reminder, nextReminderAt: this.clock.now() },
      this.data.preferences,
      this.clock.now(),
      true
    )
    this.commit(reminder)
    this.arm()
  }

  drink(reminderId: unknown): void {
    this.act('confirm', reminderId)
  }

  snooze(reminderId: unknown): void {
    this.act('snooze', reminderId)
  }

  resume(): void {
    this.reconcile()
  }

  dispose(): void {
    this.disposed = true
    this.cancelTimer?.()
  }

  private eligible(preferences = this.data.preferences): boolean {
    return preferences.remindersEnabled && isWithinActiveSchedule(preferences, this.clock.now())
  }

  private act(action: 'confirm' | 'snooze', reminderId: unknown): void {
    this.reconcile()
    const next = actOnReminder(
      this.data.reminder,
      this.data.preferences,
      action,
      reminderId,
      this.clock.now()
    )
    this.commit(next)
    this.arm()
  }

  private commit(reminder: ReminderState, preferences = this.data.preferences): void {
    if (reminder === this.data.reminder && preferences === this.data.preferences) return
    const next: StoredPet = { schemaVersion: 2, preferences, reminder }
    // Persist first: a rejected disk write must not consume an action or publish success.
    this.services.persist(next)
    this.data = next
    this.revision += 1
    this.services.onChange(this.getSnapshot())
  }

  private reconcile(): void {
    this.commit(
      advanceReminder(this.data.reminder, this.data.preferences, this.clock.now(), this.eligible())
    )
    this.arm()
  }

  private tick = (): void => {
    if (this.disposed) return
    try {
      this.reconcile()
    } catch (error) {
      this.services.onError(error)
      this.cancelTimer = this.clock.schedule(this.tick, 60_000)
    }
  }

  private arm(): void {
    this.cancelTimer?.()
    if (this.disposed || !this.data.preferences.remindersEnabled) return
    const now = this.clock.now()
    const reminder = this.data.reminder
    const deadline = reminder.transitionAt ?? (this.eligible() ? reminder.nextReminderAt : null)
    const untilMinute = 60_000 - (now % 60_000)
    const delay =
      deadline === null ? untilMinute : Math.min(untilMinute, Math.max(1, deadline - now))
    this.cancelTimer = this.clock.schedule(this.tick, delay)
  }
}
