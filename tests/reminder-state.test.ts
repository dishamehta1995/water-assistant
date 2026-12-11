import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  actOnReminder,
  advanceReminder,
  initialReminder,
  validateReminderState,
  PHASE_DURATION
} from '../src/main/reminder-state.ts'
import { DEFAULT_PREFERENCES } from '../src/shared/preferences.ts'
import type { Preferences, ReminderState } from '../src/shared/contracts.ts'
import { getPresentation } from '../src/renderer/src/avatar/engine.ts'

const preferences = DEFAULT_PREFERENCES
const start = 1_800_000_000_000
const entranceTime = PHASE_DURATION.entering + PHASE_DURATION.waving

function arrive(state: ReminderState): ReminderState {
  const entering = advanceReminder(state, preferences, state.nextReminderAt!, true)
  assert.equal(entering.phase, 'entering')
  const waving = advanceReminder(entering, preferences, entering.transitionAt!, true)
  assert.equal(waving.phase, 'waving')
  return advanceReminder(waving, preferences, waving.transitionAt!, true)
}

test('My Avatar has time for repeated walking cycles without changing snooze countdowns', () => {
  const myPet: Preferences = { ...preferences, selectedAvatar: 'my-pet' }
  const initial = initialReminder(myPet, start)
  const entering = advanceReminder(initial, myPet, initial.nextReminderAt!, true)
  assert.equal(entering.transitionAt! - entering.phaseStartedAt, 2600)
  assert.equal(
    advanceReminder(entering, myPet, entering.phaseStartedAt + 2000, true).phase,
    'entering'
  )
  const waving = advanceReminder(entering, myPet, entering.transitionAt!, true)
  const awaiting = advanceReminder(waving, myPet, waving.transitionAt!, true)
  const nodding = actOnReminder(
    awaiting,
    myPet,
    'snooze',
    awaiting.reminderId,
    awaiting.phaseStartedAt
  )
  const leaving = advanceReminder(nodding, myPet, nodding.transitionAt!, true)
  assert.equal(leaving.transitionAt! - leaving.phaseStartedAt, 2600)
  assert.equal(advanceReminder(leaving, myPet, leaving.transitionAt! - 1, true).phase, 'leaving')
  const done = advanceReminder(leaving, myPet, leaving.transitionAt!, true)
  assert.equal(done.snoozeCount, 1)
  assert.equal(done.nextReminderAt, leaving.transitionAt! + 10 * 60_000)
  const paused = advanceReminder(nodding, myPet, nodding.transitionAt!, false)
  assert.equal(paused.nextReminderAt, done.nextReminderAt)
})

test('three snoozes are accepted; a fourth attempt blocks without leaving or consuming a snooze', () => {
  let state = arrive(initialReminder(preferences, start))
  assert.equal(state.phase, 'awaiting')
  for (let count = 1; count <= 3; count++) {
    const at = state.phaseStartedAt + 100
    state = actOnReminder(state, preferences, 'snooze', state.reminderId, at)
    assert.equal(state.phase, 'acknowledging')
    assert.equal(state.outcome, 'snoozed')
    assert.equal(state.snoozeCount, count - 1)
    assert.equal(
      getPresentation(state, preferences).message,
      count === 3 ? "You've snoozed me twice already!" : "Okay, I'll be back!"
    )
    state = advanceReminder(state, preferences, state.transitionAt!, true)
    assert.equal(state.phase, 'leaving')
    assert.equal(getPresentation(state, preferences).message, null)
    const exitAt = state.transitionAt!
    state = advanceReminder(state, preferences, exitAt, true)
    assert.equal(state.phase, 'hidden')
    assert.equal(state.snoozeCount, count)
    assert.equal(state.nextReminderAt, exitAt + 10 * 60_000)
    state = arrive(state)
    assert.equal(state.phase, 'awaiting')
    assert.equal(getPresentation(state, preferences).canSnooze, true)
  }
  state = actOnReminder(state, preferences, 'snooze', state.reminderId, state.phaseStartedAt)
  assert.equal(state.phase, 'angry')
  assert.equal(state.snoozeCount, 3)
  assert.equal(state.snoozeBlocked, true)
  assert.equal(state.transitionAt, null)
  assert.equal(state.nextReminderAt, null)
  assert.throws(
    () => actOnReminder(state, preferences, 'snooze', state.reminderId, state.phaseStartedAt),
    /snooze limit/
  )
  const confirmation = actOnReminder(
    state,
    preferences,
    'confirm',
    state.reminderId,
    state.phaseStartedAt + 100
  )
  assert.equal(confirmation.phase, 'celebrating')
  const leaving = advanceReminder(confirmation, preferences, confirmation.transitionAt!, true)
  assert.deepEqual(getPresentation(leaving, preferences), {
    animation: 'walk-out',
    message: null,
    canConfirm: false,
    canSnooze: false
  })
  assert.equal(leaving.phase, 'leaving')
  state = advanceReminder(leaving, preferences, leaving.transitionAt!, true)
  assert.equal(state.phase, 'hidden')
  assert.equal(state.snoozeCount, 0)
  assert.equal(state.snoozeBlocked, false)
  assert.equal(state.nextReminderAt, state.phaseStartedAt + 45 * 60_000)
  assert.equal(arrive(state).phase, 'awaiting')
})

test('confirmation on either ordinary reminder resets escalation only after walking out', () => {
  for (const snoozeCount of [0, 1]) {
    const state = arrive({ ...initialReminder(preferences, start), snoozeCount })
    const confirmation = actOnReminder(
      state,
      preferences,
      'confirm',
      state.reminderId,
      state.phaseStartedAt
    )
    assert.equal(confirmation.snoozeCount, snoozeCount)
    const done = advanceReminder(
      confirmation,
      preferences,
      confirmation.transitionAt! + PHASE_DURATION.leaving,
      true
    )
    assert.equal(done.phase, 'hidden')
    assert.equal(done.snoozeCount, 0)
  }
})

test('duplicate, malformed, early and stale actions cannot affect a reminder', () => {
  const hidden = initialReminder(preferences, start)
  assert.throws(() => actOnReminder(hidden, preferences, 'confirm', 0, start), /no longer/)
  const entered = advanceReminder(hidden, preferences, hidden.nextReminderAt!, true)
  assert.throws(
    () => actOnReminder(entered, preferences, 'snooze', entered.reminderId, start),
    /no longer/
  )
  const waiting = arrive(hidden)
  for (const id of [null, '1', 0, waiting.reminderId - 1]) {
    assert.throws(
      () => actOnReminder(waiting, preferences, 'confirm', id, waiting.phaseStartedAt),
      /no longer/
    )
  }
  const accepted = actOnReminder(
    waiting,
    preferences,
    'snooze',
    waiting.reminderId,
    waiting.phaseStartedAt
  )
  assert.throws(
    () =>
      actOnReminder(accepted, preferences, 'snooze', accepted.reminderId, accepted.phaseStartedAt),
    /no longer/
  )
  const departed = advanceReminder(
    accepted,
    preferences,
    accepted.transitionAt! + PHASE_DURATION.leaving,
    true
  )
  const second = arrive(departed)
  assert.throws(
    () => actOnReminder(second, preferences, 'confirm', waiting.reminderId, second.phaseStartedAt),
    /no longer/
  )
})

test('sleep during exit reconciles original deadlines but starts at most one new entrance', () => {
  const waiting = arrive(initialReminder(preferences, start))
  const snoozed = actOnReminder(
    waiting,
    preferences,
    'snooze',
    waiting.reminderId,
    waiting.phaseStartedAt
  )
  const wokeAt = snoozed.phaseStartedAt + 24 * 60 * 60_000
  const afterWake = advanceReminder(snoozed, preferences, wokeAt, true)
  assert.equal(afterWake.phase, 'entering')
  assert.equal(afterWake.snoozeCount, 1)
  assert.equal(afterWake.reminderId, waiting.reminderId + 1)
  assert.equal(afterWake.phaseStartedAt, wokeAt)
  assert.equal(
    advanceReminder(afterWake, preferences, wokeAt + entranceTime, true).phase,
    'awaiting'
  )
})

test('inactive schedules hide an unhandled reminder without erasing its escalation', () => {
  const waiting = arrive({ ...initialReminder(preferences, start), snoozeCount: 3 })
  const angry = actOnReminder(
    waiting,
    preferences,
    'snooze',
    waiting.reminderId,
    waiting.phaseStartedAt
  )
  const paused = advanceReminder(angry, preferences, angry.phaseStartedAt + 1000, false)
  assert.equal(paused.phase, 'hidden')
  assert.equal(paused.snoozeCount, 3)
  assert.equal(paused.snoozeBlocked, true)
  assert.equal(arrive(paused).phase, 'angry')
})

test('persisted state validation accepts valid transitions and rejects impossible snooze states', () => {
  const waiting = arrive(initialReminder(preferences, start))
  assert.deepEqual(validateReminderState(JSON.parse(JSON.stringify(waiting))), waiting)
  for (const state of [
    { ...waiting, phase: 'angry' },
    { ...waiting, snoozeCount: 101 },
    { ...waiting, snoozeBlocked: true },
    { ...waiting, snoozeBlocked: undefined },
    { ...waiting, transitionAt: start },
    { ...waiting, phase: 'leaving', transitionAt: waiting.phaseStartedAt + 1000 },
    { ...waiting, nextReminderAt: start },
    { ...waiting, phaseStartedAt: Number.NaN }
  ])
    assert.throws(() => validateReminderState(state))
})

test('presentation warns on the third accepted snooze only and uses the final copy after refusal', () => {
  const first = arrive(initialReminder(preferences, start))
  assert.equal(getPresentation(first, preferences).message, 'Hey, time to hydrate!')
  const second = { ...first, snoozeCount: 1 }
  assert.equal(getPresentation(second, preferences).message, "It's been 10 minutes. Hydrate now!")
  const third = { ...first, snoozeCount: 2 }
  assert.equal(getPresentation(third, preferences).message, "It's been 10 minutes. Hydrate now!")
  const thirdSnooze = actOnReminder(
    third,
    preferences,
    'snooze',
    third.reminderId,
    third.phaseStartedAt
  )
  assert.equal(
    getPresentation(thirdSnooze, preferences).message,
    "You've snoozed me twice already!"
  )
  const exceeded: ReminderState = { ...first, snoozeCount: 3 }
  const angry = actOnReminder(
    exceeded,
    preferences,
    'snooze',
    exceeded.reminderId,
    exceeded.phaseStartedAt
  )
  assert.deepEqual(getPresentation(angry, preferences), {
    animation: 'angry',
    message: 'You already sent me away multiple times. Not again.',
    canConfirm: true,
    canSnooze: false
  })
  const confirmed = actOnReminder(
    angry,
    preferences,
    'confirm',
    angry.reminderId,
    angry.phaseStartedAt
  )
  assert.equal(getPresentation(confirmed, preferences).message, 'Yay! Good job!')
  const snoozed = actOnReminder(
    first,
    preferences,
    'snooze',
    first.reminderId,
    first.phaseStartedAt
  )
  assert.equal(getPresentation(snoozed, preferences).message, "Okay, I'll be back!")
  const leaving = advanceReminder(snoozed, preferences, snoozed.transitionAt!, true)
  assert.equal(getPresentation(leaving, preferences).message, null)
  assert.equal(getPresentation(leaving, preferences).animation, 'walk-out')
})
