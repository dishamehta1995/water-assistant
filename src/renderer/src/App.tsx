import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { PetSnapshot } from '../../shared/contracts'
import type { AvatarContent } from '../../shared/custom-avatar'
import { Avatar } from './avatar/Avatar'
import { preloadDefaultAvatar } from './avatar/my-pet'
import { getAvatarSize, getPresentation } from './avatar/engine'
import { Settings } from './components/Settings'

function ReminderPet({
  snapshot,
  customContent,
  busy,
  onDrink,
  onSnooze,
  onError
}: {
  snapshot: PetSnapshot
  customContent: AvatarContent | null
  busy: boolean
  onDrink: () => void
  onSnooze: () => void
  onError: (error: Error) => void
}): React.JSX.Element {
  const { reminder, preferences } = snapshot
  const presentation = getPresentation(reminder, preferences)
  const size = getAvatarSize(preferences.characterSize)
  const [elapsed] = useState(() => Math.max(0, Date.now() - reminder.phaseStartedAt))
  const duration =
    reminder.transitionAt === null ? 0 : reminder.transitionAt - reminder.phaseStartedAt
  const style = {
    '--walk-direction': preferences.screenPosition.side === 'right' ? 1 : -1,
    '--phase-duration': `${duration}ms`,
    '--phase-delay': `${-elapsed}ms`,
    '--pet-size': `${size}px`,
    '--avatar-head-inset': '0px',
    '--avatar-bottom': '0px',
    '--avatar-footroom': '0px'
  } as CSSProperties
  return (
    <div className={`pet-stage stage-${presentation.animation}`} style={style}>
      {presentation.message && (
        <section className="speech-bubble" data-interactive aria-live="polite">
          <svg
            className="bubble-outline"
            viewBox="0 0 360 200"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              className="bubble-shape"
              d="M180 11C85 2 17 32 12 87C8 137 74 168 160 171C185 173 207 170 227 166C227 178 218 187 208 193C238 184 259 172 267 156C319 138 348 115 348 86C349 40 269 8 180 11Z"
              vectorEffect="non-scaling-stroke"
            />
            <path
              className="bubble-sketch"
              d="M27 72C40 42 76 25 119 23M9 121C17 146 35 160 56 167M310 17L314 6M326 27L336 17M336 43L349 38"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <p>{presentation.message}</p>
          {presentation.canConfirm && (
            <div className="reminder-actions">
              <button disabled={busy} onClick={onDrink}>
                I drank water!
              </button>
              {presentation.canSnooze && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={onSnooze}
                  aria-label={`Remind me in ${preferences.snoozeMinutes} minutes`}
                  title={`Remind me in ${preferences.snoozeMinutes} minutes`}
                >
                  Snooze {preferences.snoozeMinutes} min
                </button>
              )}
            </div>
          )}
        </section>
      )}
      <Avatar
        avatar={preferences.selectedAvatar}
        customContent={customContent}
        animation={presentation.animation}
        size={preferences.characterSize}
        phaseStartedAt={reminder.phaseStartedAt}
        phaseDuration={duration}
        side={preferences.screenPosition.side}
        onError={onError}
      />
    </div>
  )
}

function App(): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<PetSnapshot | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [error, setError] = useState(() =>
    window.waterAssistant
      ? ''
      : 'Water Assistant could not connect to its desktop service. Please restart the app.'
  )
  const [busy, setBusy] = useState(false)
  const actionPending = useRef(false)
  const [customPack, setCustomPack] = useState<{ id: string; content: AvatarContent } | null>(null)
  const acceptSnapshot = useCallback((next: PetSnapshot) => {
    setSnapshot((previous) => (!previous || next.revision >= previous.revision ? next : previous))
  }, [])

  const reportFailure = useCallback((failure: unknown): void => {
    console.error('[Water Assistant] Action failed', failure)
    setError(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.')
  }, [])

  const customAvatar = snapshot?.preferences.customAvatar
  const customId = customAvatar?.id
  const customName = customAvatar?.name
  useEffect(() => {
    if (!customId || !customName) return
    let active = true
    void window.waterAssistant.getAvatarContent({ id: customId, name: customName }).then(
      (content) => {
        if (active) setCustomPack({ id: customId, content })
      },
      (failure: unknown) => {
        if (active) reportFailure(failure)
      }
    )
    return () => {
      active = false
    }
  }, [customId, customName, reportFailure])

  useEffect(() => {
    if (!window.waterAssistant) return
    void preloadDefaultAvatar().catch(reportFailure)
    let active = true
    const unsubscribe = window.waterAssistant.onSnapshot(acceptSnapshot)
    const unsubscribeSettings = window.waterAssistant.onSettingsVisibility(setSettingsOpen)
    void window.waterAssistant
      .getSnapshot()
      .then((next) => {
        if (active) acceptSnapshot(next)
      })
      .catch((failure: unknown) => {
        if (active) reportFailure(failure)
      })
    const updatePointer = (next: boolean): void => {
      window.waterAssistant.setInteractive(next)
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
      window.waterAssistant.setInteractive(false)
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
      await window.waterAssistant.setSettingsOpen(open)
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
            onError={reportFailure}
            canRemind={snapshot.reminder.phase === 'hidden'}
            onClose={() => void changeSettings(false)}
            onRemind={() => {
              void run(() => window.waterAssistant.remindNow()).then((accepted) => {
                if (accepted) void changeSettings(false)
              })
            }}
            onSave={async (preferences) => {
              if (await run(() => window.waterAssistant.savePreferences(preferences))) {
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
              customContent={customPack && customPack.id === customId ? customPack.content : null}
              busy={busy}
              onDrink={() => void run(() => window.waterAssistant.drink(reminder.reminderId))}
              onSnooze={() => void run(() => window.waterAssistant.snooze(reminder.reminderId))}
              onError={reportFailure}
            />
          )
        ))}
    </main>
  )
}

export default App
