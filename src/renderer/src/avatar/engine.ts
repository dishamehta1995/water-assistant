import type { Preferences, ReminderPhase, ReminderState } from '../../../shared/contracts'

export type AvatarAnimation =
  'hidden' | 'walk-in' | 'idle' | 'wave-bottle' | 'nod' | 'celebrate' | 'angry' | 'walk-out'

export function getAvatarSize(avatar: Preferences['selectedAvatar'], size: number): number {
  return avatar === 'my-pet' ? size * 2 : size
}

const animations: Record<ReminderPhase, AvatarAnimation> = {
  hidden: 'hidden',
  entering: 'walk-in',
  waving: 'wave-bottle',
  awaiting: 'idle',
  angry: 'angry',
  acknowledging: 'nod',
  celebrating: 'celebrate',
  leaving: 'walk-out'
}

export function getPresentation(
  state: ReminderState,
  preferences: Preferences
): {
  animation: AvatarAnimation
  message: string | null
  canConfirm: boolean
  canSnooze: boolean
} {
  let message: string | null = null
  if (state.outcome === 'confirmed') message = preferences.messages.confirmed
  else if (state.outcome === 'snoozed') {
    message = state.snoozeCount === 2 ? preferences.messages.third : preferences.messages.snoozed
  } else if (state.phase === 'angry') message = preferences.messages.limitExceeded
  else if (state.phase === 'awaiting') {
    message = state.snoozeCount > 0 ? preferences.messages.second : preferences.messages.first
  }
  return {
    animation: animations[state.phase],
    message:
      state.phase === 'leaving'
        ? null
        : (message?.replaceAll('{snoozeMinutes}', String(state.snoozeDurationMinutes)) ?? null),
    canConfirm: state.phase === 'awaiting' || state.phase === 'angry',
    canSnooze: state.phase === 'awaiting' && !state.snoozeBlocked
  }
}
