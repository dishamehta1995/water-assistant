import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { PetSnapshot } from '../../shared/contracts'
import { Avatar } from './avatar/Avatar'
import { getAvatarSize, getPresentation } from './avatar/engine'
import { Settings } from './components/Settings'

function ReminderPet({
  snapshot,
  busy,
  onDrink,
  onSnooze,
  onSettings,
  onError
}: {
  snapshot: PetSnapshot
  busy: boolean
  onDrink: () => void
  onSnooze: () => void
  onSettings: () => void
  onError: (error: Error) => void
}): React.JSX.Element {
  const { reminder, preferences } = snapshot
  const presentation = getPresentation(reminder, preferences)
  const size = getAvatarSize(preferences.selectedAvatar, preferences.characterSize)
  const isMyPet = preferences.selectedAvatar === 'my-pet'
  const [elapsed] = useState(() => Math.max(0, Date.now() - reminder.phaseStartedAt))
  const duration =
    reminder.transitionAt === null ? 0 : reminder.transitionAt - reminder.phaseStartedAt
  const style = {
    '--travel': preferences.screenPosition.side === 'right' ? '420px' : '-420px',
    '--phase-duration': `${duration}ms`,
    '--phase-delay': `${-elapsed}ms`,
    '--pet-size': `${size}px`,
    '--toolbar-offset': `${size * (isMyPet ? 0.2 : 0.4)}px`,
    // Keep the PNG pack's 22px ground padding below the window edge.
    '--avatar-bottom': isMyPet ? `${(-22 * size) / 512}px` : '34px',
    '--avatar-footroom': isMyPet ? '0px' : '12px'
  } as CSSProperties
  return (
    <div className={`pet-stage stage-${presentation.animation}`} style={style}>
      {presentation.message && (
        <section className="speech-bubble" data-interactive aria-live="polite">
          <p>{presentation.message}</p>
          {presentation.canConfirm && (
            <div className="reminder-actions">
              <button disabled={busy} onClick={onDrink}>
                I drank water!
              </button>
              {presentation.canSnooze && (
                <button className="secondary" disabled={busy} onClick={onSnooze}>
                  Remind me in {preferences.snoozeMinutes} minutes
                </button>
              )}
            </div>
          )}
        </section>
      )}
      <Avatar
        avatar={preferences.selectedAvatar}
        animation={presentation.animation}
        size={preferences.characterSize}
        phaseStartedAt={reminder.phaseStartedAt}
        phaseDuration={duration}
        side={preferences.screenPosition.side}
        onError={onError}
      />
      <nav className="pet-toolbar" aria-label="Pet controls" data-interactive>
        <button
          type="button"
          className="tool-button"
          title="Settings"
          aria-label="Settings"
          onClick={onSettings}
        >
          ⚙
        </button>
      </nav>
    </div>
  )
}

function App(): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<PetSnapshot | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [error, setError] = useState(() =>
    window.waterPet
      ? ''
      : 'Water Pet could not connect to its desktop service. Please restart the app.'
  )
  const [busy, setBusy] = useState(false)
  const actionPending = useRef(false)
  const acceptSnapshot = useCallback((next: PetSnapshot) => {
    setSnapshot((previous) => (!previous || next.revision >= previous.revision ? next : previous))
  }, [])

  const reportFailure = useCallback((failure: unknown): void => {
    console.error('[Water Pet] Action failed', failure)
    setError(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.')
  }, [])

  useEffect(() => {
    if (!window.waterPet) return
    let active = true
    const unsubscribe = window.waterPet.onSnapshot(acceptSnapshot)
    const unsubscribeSettings = window.waterPet.onSettingsVisibility(setSettingsOpen)
    void window.waterPet
      .getSnapshot()
      .then((next) => {
        if (active) acceptSnapshot(next)
      })
      .catch((failure: unknown) => {
        if (active) reportFailure(failure)
      })
    let interactive = false
    const updatePointer = (next: boolean): void => {
      if (interactive === next) return
      interactive = next
      window.waterPet.setInteractive(next)
    }
    const move = (event: MouseEvent): void => {
      updatePointer(event.target instanceof Element && !!event.target.closest('[data-interactive]'))
    }
    const leave = (): void => updatePointer(false)
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseleave', leave)
    return () => {
      active = false
      unsubscribe()
      unsubscribeSettings()
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseleave', leave)
      window.waterPet.setInteractive(false)
    }
  }, [acceptSnapshot, reportFailure])

  async function run(action: () => Promise<PetSnapshot>): Promise<boolean> {
    if (actionPending.current) return false
    actionPending.current = true
    setBusy(true)
    setError('')
    try {
      acceptSnapshot(await action())
      return true
    } catch (failure) {
      reportFailure(failure)
      return false
    } finally {
      actionPending.current = false
      setBusy(false)
    }
  }

  async function changeSettings(open: boolean): Promise<void> {
    try {
      await window.waterPet.setSettingsOpen(open)
    } catch (failure) {
      reportFailure(failure)
    }
  }

  const reminder = snapshot?.reminder
  return (
    <main className="pet-window" data-phase={reminder?.phase ?? 'hidden'}>
      {error && (
        <div className="error-message" role="alert" data-interactive>
          <span>{error}</span>
          <button type="button" className="secondary" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}
      {snapshot &&
        (settingsOpen ? (
          <Settings
            preferences={snapshot.preferences}
            busy={busy}
            canRemind={snapshot.reminder.phase === 'hidden'}
            onClose={() => void changeSettings(false)}
            onRemind={() => {
              void run(() => window.waterPet.remindNow()).then((accepted) => {
                if (accepted) void changeSettings(false)
              })
            }}
            onSave={async (preferences) => {
              if (await run(() => window.waterPet.savePreferences(preferences))) {
                await changeSettings(false)
              }
            }}
          />
        ) : (
          reminder &&
          reminder.phase !== 'hidden' && (
            <ReminderPet
              key={`${reminder.reminderId}:${reminder.phase}:${reminder.phaseStartedAt}`}
              snapshot={snapshot}
              busy={busy}
              onDrink={() => void run(() => window.waterPet.drink(reminder.reminderId))}
              onSnooze={() => void run(() => window.waterPet.snooze(reminder.reminderId))}
              onSettings={() => void changeSettings(true)}
              onError={reportFailure}
            />
          )
        ))}
    </main>
  )
}

export default App
