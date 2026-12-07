import type { Preferences, ReminderPhase, ReminderState } from '../shared/contracts'
import { MAX_SNOOZES } from '../shared/contracts.ts'

export const PHASE_DURATION = {
  entering: 1100,
  waving: 1000,
  acknowledging: 1400,
  celebrating: 1800,
  leaving: 1100
} as const

function walkDuration(preferences: Preferences): number {
  return preferences.selectedAvatar === 'my-pet' ? 2600 : PHASE_DURATION.entering
}

export function initialReminder(preferences: Preferences, now: number): ReminderState {
  return {
    phase: 'hidden',
    reminderId: 0,
    snoozeCount: 0,
    snoozeBlocked: false,
    snoozeDurationMinutes: preferences.snoozeMinutes,
    phaseStartedAt: now,
    transitionAt: null,
    nextReminderAt: now + preferences.reminderIntervalMinutes * 60_000,
    outcome: null
  }
}

function enterPhase(
  state: ReminderState,
  phase: ReminderPhase,
  at: number,
  duration?: number
): ReminderState {
  return { ...state, phase, phaseStartedAt: at, transitionAt: duration ? at + duration : null }
}

function finishExit(state: ReminderState, preferences: Preferences, at: number): ReminderState {
  return {
    ...enterPhase(state, 'hidden', at),
    snoozeCount: state.outcome === 'confirmed' ? 0 : state.snoozeCount + 1,
    snoozeBlocked: false,
    nextReminderAt:
      at +
      (state.outcome === 'snoozed'
        ? state.snoozeDurationMinutes
        : preferences.reminderIntervalMinutes) *
        60_000,
    outcome: null
  }
}

export function advanceReminder(
  state: ReminderState,
  preferences: Preferences,
  now: number,
  eligible: boolean
): ReminderState {
  let next = state
  if (next.snoozeBlocked && next.snoozeCount < preferences.maxSnoozes) {
    next = { ...next, snoozeBlocked: false }
    if (next.phase === 'angry') next = enterPhase(next, 'awaiting', now)
  }
  if (!eligible) {
    if (next.phase === 'hidden') return next
    if (next.outcome !== null) {
      const exitAt =
        next.phase === 'leaving'
          ? next.transitionAt!
          : next.transitionAt! + walkDuration(preferences)
      return finishExit(next, preferences, exitAt)
    }
    return {
      ...enterPhase(next, 'hidden', now),
      nextReminderAt: now
    }
  }

  for (;;) {
    if (next.phase === 'hidden') {
      if (next.nextReminderAt === null || next.nextReminderAt > now) return next
      // Only a new entrance is anchored to now; overdue animations finish on their original timeline.
      return {
        ...enterPhase(next, 'entering', now, walkDuration(preferences)),
        reminderId: next.reminderId + 1,
        nextReminderAt: null
      }
    }
    if (next.transitionAt === null || next.transitionAt > now) return next
    const at = next.transitionAt
    switch (next.phase) {
      case 'entering':
        next = enterPhase(next, 'waving', at, PHASE_DURATION.waving)
        break
      case 'waving':
        next = enterPhase(next, next.snoozeBlocked ? 'angry' : 'awaiting', at)
        break
      case 'acknowledging':
      case 'celebrating':
        next = enterPhase(next, 'leaving', at, walkDuration(preferences))
        break
      case 'leaving':
        next = finishExit(next, preferences, at)
        break
      default:
        return next
    }
  }
}

export function actOnReminder(
  state: ReminderState,
  preferences: Preferences,
  action: 'confirm' | 'snooze',
  reminderId: unknown,
  now: number
): ReminderState {
  if (
    !Number.isSafeInteger(reminderId) ||
    reminderId !== state.reminderId ||
    (state.phase !== 'awaiting' && state.phase !== 'angry')
  ) {
    throw new Error('This reminder is no longer awaiting an action.')
  }
  if (action === 'snooze') {
    if (state.phase === 'angry' || state.snoozeBlocked) {
      throw new Error('The snooze limit has been reached. Please confirm drinking water.')
    }
    if (state.snoozeCount >= preferences.maxSnoozes) {
      return {
        ...enterPhase(state, 'angry', now),
        snoozeBlocked: true
      }
    }
    return {
      ...enterPhase(state, 'acknowledging', now, PHASE_DURATION.acknowledging),
      snoozeDurationMinutes: preferences.snoozeMinutes,
      outcome: 'snoozed'
    }
  }
  return {
    ...enterPhase(state, 'celebrating', now, PHASE_DURATION.celebrating),
    outcome: 'confirmed'
  }
}

export function validateReminderState(value: unknown): ReminderState {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid reminder state.')
  const phases: ReminderPhase[] = [
    'hidden',
    'entering',
    'waving',
    'awaiting',
    'angry',
    'acknowledging',
    'celebrating',
    'leaving'
  ]
  const phase = 'phase' in value ? phases.find((phase) => phase === value.phase) : undefined
  const timestamp = (time: unknown): time is number =>
    typeof time === 'number' && Number.isSafeInteger(time) && time >= 0
  if (
    !phase ||
    !('reminderId' in value) ||
    !timestamp(value.reminderId) ||
    !('snoozeCount' in value) ||
    typeof value.snoozeCount !== 'number' ||
    !Number.isInteger(value.snoozeCount) ||
    value.snoozeCount < 0 ||
    value.snoozeCount > MAX_SNOOZES ||
    !('snoozeBlocked' in value) ||
    typeof value.snoozeBlocked !== 'boolean' ||
    !('snoozeDurationMinutes' in value) ||
    typeof value.snoozeDurationMinutes !== 'number' ||
    !Number.isInteger(value.snoozeDurationMinutes) ||
    value.snoozeDurationMinutes < 1 ||
    value.snoozeDurationMinutes > 240 ||
    !('phaseStartedAt' in value) ||
    !timestamp(value.phaseStartedAt) ||
    !('transitionAt' in value) ||
    (value.transitionAt !== null && !timestamp(value.transitionAt)) ||
    !('nextReminderAt' in value) ||
    (value.nextReminderAt !== null && !timestamp(value.nextReminderAt)) ||
    !('outcome' in value) ||
    (value.outcome !== null && value.outcome !== 'confirmed' && value.outcome !== 'snoozed')
  )
    throw new Error('Invalid reminder state fields.')

  const timed =
    phase === 'entering' ||
    phase === 'waving' ||
    phase === 'acknowledging' ||
    phase === 'celebrating' ||
    phase === 'leaving'
  if (
    timed !== (value.transitionAt !== null) ||
    (value.transitionAt !== null && value.transitionAt <= value.phaseStartedAt) ||
    (phase === 'hidden') !== (value.nextReminderAt !== null) ||
    (phase === 'angry' && !value.snoozeBlocked) ||
    (phase === 'awaiting' && value.snoozeBlocked) ||
    (value.snoozeBlocked && value.outcome === 'snoozed') ||
    (phase === 'acknowledging' &&
      (value.outcome !== 'snoozed' || value.snoozeCount >= MAX_SNOOZES)) ||
    (phase === 'celebrating' && value.outcome !== 'confirmed') ||
    (phase === 'leaving' && value.outcome === null) ||
    (phase === 'leaving' && value.outcome === 'snoozed' && value.snoozeCount >= MAX_SNOOZES) ||
    (!['acknowledging', 'celebrating', 'leaving'].includes(phase) && value.outcome !== null)
  )
    throw new Error('Inconsistent reminder state.')

  return {
    phase,
    reminderId: value.reminderId,
    snoozeCount: value.snoozeCount,
    snoozeBlocked: value.snoozeBlocked,
    snoozeDurationMinutes: value.snoozeDurationMinutes,
    phaseStartedAt: value.phaseStartedAt,
    transitionAt: value.transitionAt,
    nextReminderAt: value.nextReminderAt,
    outcome: value.outcome
  }
}
