import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ReminderEngine, isWithinActiveSchedule } from '../src/main/reminders.ts'
import type { SchedulerClock } from '../src/main/reminders.ts'
import { initialReminder, PHASE_DURATION } from '../src/main/reminder-state.ts'
import { DEFAULT_PREFERENCES, validatePreferences } from '../src/shared/preferences.ts'
import type { PetSnapshot, Preferences, StoredPet } from '../src/shared/contracts.ts'

class FakeClock implements SchedulerClock {
  private time = new Date(2026, 0, 1, 12).getTime()
  private id = 0
  private tasks = new Map<number, { at: number; callback: () => void }>()

  now(): number {
    return this.time
  }
  schedule(callback: () => void, delay: number): () => void {
    const id = this.id++
    this.tasks.set(id, { at: this.time + delay, callback })
    return () => {
      this.tasks.delete(id)
    }
  }
  advance(milliseconds: number): void {
    const end = this.time + milliseconds
    for (;;) {
      const next = [...this.tasks.entries()].sort((a, b) => a[1].at - b[1].at)[0]
      if (!next || next[1].at > end) break
      this.time = next[1].at
      this.tasks.delete(next[0])
      next[1].callback()
    }
    this.time = end
  }
  sleep(milliseconds: number): void {
    this.time += milliseconds
  }
}

function setup(overrides: Partial<Preferences> = {}): {
  clock: FakeClock
  engine: ReminderEngine
  changes: PetSnapshot[]
  errors: unknown[]
  services: ConstructorParameters<typeof ReminderEngine>[1]
  saved: () => StoredPet
  failWrites: (fail: boolean) => void
} {
  const clock = new FakeClock()
  const preferences = { ...structuredClone(DEFAULT_PREFERENCES), ...overrides }
  const changes: PetSnapshot[] = []
  const errors: unknown[] = []
  let durable: StoredPet = {
    schemaVersion: 2,
    preferences,
    reminder: initialReminder(preferences, clock.now())
  }
  let failWrites = false
  const services = {
    persist: (data: StoredPet): void => {
      if (failWrites) throw new Error('Disk unavailable')
      durable = structuredClone(data)
    },
    onChange: (snapshot: PetSnapshot): void => {
      changes.push(snapshot)
    },
    onError: (error: unknown): void => {
      errors.push(error)
    }
  }
  const engine = new ReminderEngine(durable, services, clock)
  engine.start()
  return {
    clock,
    engine,
    changes,
    errors,
    services,
    saved: () => structuredClone(durable),
    failWrites: (fail: boolean): void => {
      failWrites = fail
    }
  }
}

const entranceTime = PHASE_DURATION.entering + PHASE_DURATION.waving
const snoozeExitTime = PHASE_DURATION.acknowledging + PHASE_DURATION.leaving
const confirmationExitTime = PHASE_DURATION.celebrating + PHASE_DURATION.leaving

test('default scheduler stays hidden for 45 minutes and creates only one outstanding reminder', () => {
  const { clock, engine, changes } = setup()
  clock.advance(45 * 60_000 - 1)
  assert.equal(engine.getSnapshot().reminder.phase, 'hidden')
  clock.advance(1)
  assert.equal(engine.getSnapshot().reminder.phase, 'entering')
  clock.advance(entranceTime)
  assert.equal(engine.getSnapshot().reminder.phase, 'awaiting')
  clock.advance(90 * 60_000)
  assert.equal(changes.filter((change) => change.reminder.phase === 'entering').length, 1)
  engine.dispose()
})

test('scheduler accepts three complete snoozes and persists refusal of a fourth attempt', () => {
  const { clock, engine } = setup()
  engine.remindNow()
  clock.advance(entranceTime)
  const firstId = engine.getSnapshot().reminder.reminderId
  for (let count = 1; count <= 3; count++) {
    const id = engine.getSnapshot().reminder.reminderId
    engine.snooze(id)
    assert.throws(() => engine.snooze(id), /no longer/)
    clock.advance(snoozeExitTime)
    assert.equal(engine.getSnapshot().reminder.phase, 'hidden')
    assert.equal(engine.getSnapshot().reminder.snoozeCount, count)
    assert.equal(engine.getSnapshot().reminder.nextReminderAt, clock.now() + 10 * 60_000)
    clock.advance(10 * 60_000 - 1)
    assert.equal(engine.getSnapshot().reminder.phase, 'hidden')
    clock.advance(1 + entranceTime)
  }
  const fourth = engine.getSnapshot().reminder
  assert.equal(fourth.phase, 'awaiting')
  engine.snooze(fourth.reminderId)
  assert.equal(engine.getSnapshot().reminder.phase, 'angry')
  assert.equal(engine.getSnapshot().reminder.snoozeCount, 3)
  assert.equal(engine.getSnapshot().reminder.snoozeBlocked, true)
  assert.equal(engine.getSnapshot().reminder.nextReminderAt, null)
  assert.throws(() => engine.snooze(fourth.reminderId), /snooze limit/)
  assert.throws(() => engine.drink(firstId), /no longer/)
  engine.drink(fourth.reminderId)
  assert.throws(() => engine.drink(fourth.reminderId), /no longer/)
  clock.advance(confirmationExitTime)
  assert.equal(engine.getSnapshot().reminder.phase, 'hidden')
  assert.equal(engine.getSnapshot().reminder.snoozeCount, 0)
  assert.equal(engine.getSnapshot().reminder.snoozeBlocked, false)
  assert.equal(engine.getSnapshot().reminder.nextReminderAt, clock.now() + 45 * 60_000)
  engine.dispose()
})

test('configured limits including zero are enforced only on an extra attempt', () => {
  for (const limit of [0, 1, 5]) {
    const { clock, engine } = setup({ maxSnoozes: limit })
    engine.remindNow()
    clock.advance(entranceTime)
    for (let count = 0; count < limit; count++) {
      assert.equal(engine.getSnapshot().reminder.phase, 'awaiting')
      engine.snooze(engine.getSnapshot().reminder.reminderId)
      clock.advance(snoozeExitTime + 10 * 60_000 + entranceTime)
    }
    assert.equal(engine.getSnapshot().reminder.phase, 'awaiting')
    engine.snooze(engine.getSnapshot().reminder.reminderId)
    const blocked = engine.getSnapshot().reminder
    assert.equal(blocked.phase, 'angry')
    assert.equal(blocked.snoozeCount, limit)
    clock.sleep(24 * 60 * 60_000)
    engine.resume()
    assert.deepEqual(engine.getSnapshot().reminder, blocked)
    engine.dispose()
  }
})

test('a refused attempt survives restart and disabling; raising the limit unlocks without resetting count', () => {
  const context = setup({ maxSnoozes: 0 })
  const { engine, clock, services } = context
  engine.remindNow()
  clock.advance(entranceTime)
  engine.snooze(engine.getSnapshot().reminder.reminderId)
  const blocked = engine.getSnapshot().reminder
  engine.dispose()
  const restarted = new ReminderEngine(context.saved(), services, clock)
  restarted.start()
  assert.deepEqual(restarted.getSnapshot().reminder, blocked)
  restarted.updatePreferences({ ...restarted.getSnapshot().preferences, remindersEnabled: false })
  assert.equal(restarted.getSnapshot().reminder.phase, 'hidden')
  assert.equal(restarted.getSnapshot().reminder.snoozeBlocked, true)
  restarted.updatePreferences({ ...restarted.getSnapshot().preferences, remindersEnabled: true })
  clock.advance(entranceTime)
  assert.equal(restarted.getSnapshot().reminder.phase, 'angry')
  const id = restarted.getSnapshot().reminder.reminderId
  restarted.updatePreferences({ ...restarted.getSnapshot().preferences, maxSnoozes: 1 })
  assert.equal(restarted.getSnapshot().reminder.phase, 'awaiting')
  assert.equal(restarted.getSnapshot().reminder.snoozeCount, 0)
  assert.equal(restarted.getSnapshot().reminder.snoozeBlocked, false)
  restarted.snooze(id)
  clock.advance(snoozeExitTime + 10 * 60_000 + entranceTime)
  assert.equal(restarted.getSnapshot().reminder.snoozeCount, 1)
  restarted.snooze(restarted.getSnapshot().reminder.reminderId)
  assert.equal(restarted.getSnapshot().reminder.phase, 'angry')
  restarted.updatePreferences({ ...restarted.getSnapshot().preferences, maxSnoozes: 2 })
  assert.equal(restarted.getSnapshot().reminder.phase, 'awaiting')
  assert.equal(restarted.getSnapshot().reminder.snoozeCount, 1)
  restarted.dispose()
})

test('lowering a limit preserves an accepted snooze and a failed refusal write consumes nothing', () => {
  const context = setup({ maxSnoozes: 3 })
  const { engine, clock } = context
  engine.remindNow()
  clock.advance(entranceTime)
  engine.snooze(engine.getSnapshot().reminder.reminderId)
  engine.updatePreferences({ ...engine.getSnapshot().preferences, maxSnoozes: 0 })
  clock.advance(snoozeExitTime)
  assert.equal(engine.getSnapshot().reminder.snoozeCount, 1)
  assert.equal(engine.getSnapshot().reminder.nextReminderAt, clock.now() + 10 * 60_000)
  clock.advance(10 * 60_000 + entranceTime)
  const before = engine.getSnapshot()
  const saved = context.saved()
  context.failWrites(true)
  assert.throws(() => engine.snooze(before.reminder.reminderId), /Disk unavailable/)
  assert.deepEqual(engine.getSnapshot(), before)
  assert.deepEqual(context.saved(), saved)
  context.failWrites(false)
  engine.snooze(before.reminder.reminderId)
  assert.equal(engine.getSnapshot().reminder.phase, 'angry')
  assert.equal(engine.getSnapshot().reminder.snoozeCount, 1)
  engine.dispose()
})

test('restart retains snooze count, exact deadline and reminder IDs', () => {
  const context = setup()
  const { clock, engine, services } = context
  engine.remindNow()
  clock.advance(entranceTime)
  engine.snooze(engine.getSnapshot().reminder.reminderId)
  clock.advance(snoozeExitTime + 2 * 60_000)
  const expected = engine.getSnapshot().reminder
  engine.dispose()
  const restarted = new ReminderEngine(context.saved(), services, clock)
  restarted.start()
  assert.deepEqual(restarted.getSnapshot().reminder, expected)
  clock.advance(8 * 60_000 - 1)
  assert.equal(restarted.getSnapshot().reminder.phase, 'hidden')
  clock.advance(1 + entranceTime)
  assert.equal(restarted.getSnapshot().reminder.phase, 'awaiting')
  assert.equal(restarted.getSnapshot().reminder.snoozeCount, 1)
  assert.equal(restarted.getSnapshot().reminder.reminderId, expected.reminderId + 1)
  restarted.dispose()
})

test('wake and restart after missed deadlines produce one entrance, not a backlog', () => {
  const context = setup()
  context.engine.dispose()
  context.clock.sleep(8 * 60 * 60_000)
  const restarted = new ReminderEngine(context.saved(), context.services, context.clock)
  restarted.start()
  const id = restarted.getSnapshot().reminder.reminderId
  assert.equal(restarted.getSnapshot().reminder.phase, 'entering')
  restarted.resume()
  restarted.resume()
  assert.equal(restarted.getSnapshot().reminder.reminderId, id)
  context.clock.advance(entranceTime)
  restarted.drink(id)
  context.clock.sleep(8 * 60 * 60_000)
  restarted.resume()
  assert.equal(restarted.getSnapshot().reminder.phase, 'entering')
  assert.equal(restarted.getSnapshot().reminder.snoozeCount, 0)
  assert.equal(restarted.getSnapshot().reminder.reminderId, id + 1)
  restarted.dispose()
})

test('size/message changes preserve deadlines; disabled reminders preserve pending escalation', () => {
  const { clock, engine } = setup()
  const deadline = engine.getSnapshot().reminder.nextReminderAt
  clock.advance(60_000)
  engine.updatePreferences({ ...DEFAULT_PREFERENCES, characterSize: 180 })
  assert.equal(engine.getSnapshot().reminder.nextReminderAt, deadline)
  engine.remindNow()
  clock.advance(entranceTime)
  engine.snooze(engine.getSnapshot().reminder.reminderId)
  clock.advance(snoozeExitTime)
  engine.updatePreferences({ ...DEFAULT_PREFERENCES, remindersEnabled: false })
  clock.advance(2 * 60 * 60_000)
  assert.equal(engine.getSnapshot().reminder.phase, 'hidden')
  assert.equal(engine.getSnapshot().reminder.snoozeCount, 1)
  assert.throws(() => engine.remindNow(), /Enable reminders/)
  engine.updatePreferences(DEFAULT_PREFERENCES)
  assert.equal(engine.getSnapshot().reminder.phase, 'entering')
  assert.equal(engine.getSnapshot().reminder.snoozeCount, 1)
  engine.dispose()
})

test('active hours defer overdue reminders and hide unhandled reminders at the end boundary', () => {
  const { clock, engine } = setup({
    activeHours: { enabled: true, start: '13:00', end: '14:00' }
  })
  clock.advance(60 * 60_000 - 1)
  assert.equal(engine.getSnapshot().reminder.phase, 'hidden')
  clock.advance(1 + entranceTime)
  assert.equal(engine.getSnapshot().reminder.phase, 'awaiting')
  clock.advance(60 * 60_000 - entranceTime)
  assert.equal(engine.getSnapshot().reminder.phase, 'hidden')
  assert.throws(() => engine.remindNow(), /active day and time/)
  engine.dispose()
})

test('overnight ranges belong to their starting active day, with exclusive end boundaries', () => {
  const preferences = {
    ...DEFAULT_PREFERENCES,
    activeDays: [1],
    activeHours: { enabled: true, start: '22:00', end: '06:00' }
  }
  const at = (day: number, hours: number, minutes = 0): number =>
    new Date(2026, 0, day, hours, minutes).getTime()
  assert.equal(isWithinActiveSchedule(preferences, at(5, 21, 59)), false)
  assert.equal(isWithinActiveSchedule(preferences, at(5, 22)), true)
  assert.equal(isWithinActiveSchedule(preferences, at(6, 3)), true)
  assert.equal(isWithinActiveSchedule(preferences, at(6, 6)), false)
  assert.equal(isWithinActiveSchedule(preferences, at(6, 22)), false)
  assert.equal(
    isWithinActiveSchedule(
      { ...preferences, activeHours: { ...preferences.activeHours, enabled: false } },
      at(6, 3)
    ),
    false
  )
})

test('failed action persistence consumes neither the action nor the snooze; retry succeeds once', () => {
  const context = setup()
  context.engine.remindNow()
  context.clock.advance(entranceTime)
  const before = context.engine.getSnapshot()
  const saved = context.saved()
  context.failWrites(true)
  assert.throws(() => context.engine.snooze(before.reminder.reminderId), /Disk unavailable/)
  assert.deepEqual(context.engine.getSnapshot(), before)
  assert.deepEqual(context.saved(), saved)
  assert.throws(
    () => context.engine.updatePreferences({ ...before.preferences, characterSize: 180 }),
    /Disk unavailable/
  )
  assert.deepEqual(context.engine.getSnapshot(), before)
  context.failWrites(false)
  context.engine.snooze(before.reminder.reminderId)
  assert.equal(context.engine.getSnapshot().reminder.phase, 'acknowledging')
  context.clock.advance(snoozeExitTime)
  assert.equal(context.engine.getSnapshot().reminder.snoozeCount, 1)
  context.engine.dispose()
})

test('background persistence failures are reported and retried without duplicate reminders', () => {
  const context = setup()
  context.failWrites(true)
  context.clock.advance(45 * 60_000)
  assert.equal(context.engine.getSnapshot().reminder.phase, 'hidden')
  assert.equal(context.errors.length, 1)
  context.failWrites(false)
  context.clock.advance(60_000)
  assert.equal(context.engine.getSnapshot().reminder.phase, 'entering')
  assert.equal(context.engine.getSnapshot().reminder.reminderId, 1)
  context.engine.dispose()
})

test('custom snooze settings are captured when accepted and are not changed mid-countdown', () => {
  const { clock, engine } = setup({ snoozeMinutes: 7 })
  engine.remindNow()
  clock.advance(entranceTime)
  engine.snooze(engine.getSnapshot().reminder.reminderId)
  engine.updatePreferences({ ...engine.getSnapshot().preferences, snoozeMinutes: 15 })
  clock.advance(snoozeExitTime)
  assert.equal(engine.getSnapshot().reminder.nextReminderAt, clock.now() + 7 * 60_000)
  assert.equal(engine.getSnapshot().reminder.snoozeDurationMinutes, 7)
  engine.dispose()
})

test('preference validation rejects invalid IPC data and returns independent nested settings', () => {
  for (const invalid of [
    null,
    { ...DEFAULT_PREFERENCES, reminderIntervalMinutes: 0 },
    { ...DEFAULT_PREFERENCES, snoozeMinutes: Number.NaN },
    { ...DEFAULT_PREFERENCES, maxSnoozes: -1 },
    { ...DEFAULT_PREFERENCES, maxSnoozes: 101 },
    { ...DEFAULT_PREFERENCES, maxSnoozes: 1.5 },
    { ...DEFAULT_PREFERENCES, maxSnoozes: '3' },
    { ...DEFAULT_PREFERENCES, maxSnoozes: undefined },
    { ...DEFAULT_PREFERENCES, characterSize: 181 },
    { ...DEFAULT_PREFERENCES, remindersEnabled: 'true' },
    { ...DEFAULT_PREFERENCES, selectedAvatar: '../file.png' },
    { ...DEFAULT_PREFERENCES, activeHours: { enabled: true, start: '25:00', end: '06:00' } },
    { ...DEFAULT_PREFERENCES, activeHours: { enabled: true, start: '09:00', end: '09:00' } },
    { ...DEFAULT_PREFERENCES, activeDays: [] },
    { ...DEFAULT_PREFERENCES, activeDays: [1, 1] },
    { ...DEFAULT_PREFERENCES, activeDays: [7] },
    { ...DEFAULT_PREFERENCES, screenPosition: { side: 'right', x: null, y: 1 } },
    { ...DEFAULT_PREFERENCES, messages: { ...DEFAULT_PREFERENCES.messages, first: '' } }
  ])
    assert.throws(() => validatePreferences(invalid))
  const validated = validatePreferences(DEFAULT_PREFERENCES)
  validated.activeHours.start = '08:00'
  validated.activeDays.pop()
  assert.equal(DEFAULT_PREFERENCES.activeHours.start, '09:00')
  assert.equal(DEFAULT_PREFERENCES.activeDays.length, 7)
})
