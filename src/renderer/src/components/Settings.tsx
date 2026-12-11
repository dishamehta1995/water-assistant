import { useEffect, useState } from 'react'
import type { LoginSettings, Preferences } from '../../../shared/contracts'
import type { CustomAvatar } from '../../../shared/custom-avatar'
import { MAX_SNOOZES } from '../../../shared/contracts'
import { getAvatarSize } from '../avatar/engine'
import logo from '../../../../resources/icon.png'

interface Props {
  preferences: Preferences
  busy: boolean
  onSave: (preferences: Preferences) => Promise<void>
  onClose: () => void
  onRemind: () => void
  canRemind: boolean
  onError: (error: unknown) => void
}

const DAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' }
]
const MESSAGE_FIELDS = [
  ['first', 'First reminder'],
  ['second', 'Follow-up reminder'],
  ['third', 'Third snooze acknowledgment'],
  ['limitExceeded', 'Snooze limit exceeded'],
  ['snoozed', 'Snooze acknowledgment'],
  ['confirmed', 'Celebration']
] as const

export function Settings({
  preferences,
  busy,
  onSave,
  onClose,
  onRemind,
  canRemind,
  onError
}: Props): React.JSX.Element {
  const [interval, setInterval] = useState(String(preferences.reminderIntervalMinutes))
  const [snooze, setSnooze] = useState(String(preferences.snoozeMinutes))
  const [maxSnoozes, setMaxSnoozes] = useState(String(preferences.maxSnoozes))
  const [size, setSize] = useState(preferences.characterSize)
  const [enabled, setEnabled] = useState(preferences.remindersEnabled)
  const [hours, setHours] = useState(preferences.activeHours)
  const [days, setDays] = useState(preferences.activeDays)
  const [position, setPosition] = useState(preferences.screenPosition)
  const [messages, setMessages] = useState(preferences.messages)
  const [login, setLogin] = useState<LoginSettings | null>(null)
  const [loginBusy, setLoginBusy] = useState(false)
  const [selectedAvatar, setSelectedAvatar] = useState(preferences.selectedAvatar)
  const [customAvatar, setCustomAvatar] = useState(preferences.customAvatar)
  const [avatars, setAvatars] = useState<CustomAvatar[]>(
    preferences.customAvatar ? [preferences.customAvatar] : []
  )
  const [avatarBusy, setAvatarBusy] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    let active = true
    void window.waterAssistant
      .listAvatars()
      .then(
        (saved) => {
          if (active) setAvatars(saved)
        },
        (error: unknown) => {
          if (active) onError(error)
        }
      )
      .finally(() => {
        if (active) setAvatarBusy(false)
      })
    return () => {
      active = false
    }
  }, [onError])

  async function uploadAvatar(): Promise<void> {
    setAvatarBusy(true)
    try {
      const avatar = await window.waterAssistant.importAvatar()
      if (avatar) {
        setConfirmDelete(false)
        setAvatars((saved) => [...saved, avatar])
        setCustomAvatar(avatar)
        setSelectedAvatar('custom')
      }
    } catch (error) {
      onError(error)
    } finally {
      setAvatarBusy(false)
    }
  }

  async function minimizeSettings(): Promise<void> {
    try {
      await window.waterAssistant.minimizeSettings()
    } catch (error) {
      onError(error)
    }
  }

  async function deleteAvatar(): Promise<void> {
    if (!customAvatar) return
    setAvatarBusy(true)
    try {
      await window.waterAssistant.deleteAvatar(customAvatar)
      setAvatars((saved) => saved.filter((avatar) => avatar.id !== customAvatar.id))
      setCustomAvatar(null)
      setSelectedAvatar('my-pet')
      setConfirmDelete(false)
    } catch (error) {
      onError(error)
    } finally {
      setAvatarBusy(false)
    }
  }

  useEffect(() => {
    let active = true
    void window.waterAssistant.getLoginSettings().then(
      (next) => {
        if (active) setLogin(next)
      },
      (error: unknown) => {
        if (active) onError(error)
      }
    )
    return () => {
      active = false
    }
  }, [onError])

  async function changeLogin(enabled: boolean): Promise<void> {
    setLoginBusy(true)
    try {
      setLogin(await window.waterAssistant.setLoginSettings(enabled))
    } catch (error) {
      onError(error)
    } finally {
      setLoginBusy(false)
    }
  }

  return (
    <form
      className="settings-panel"
      data-interactive
      aria-label="Water Assistant settings"
      onSubmit={(event) => {
        event.preventDefault()
        void onSave({
          ...preferences,
          reminderIntervalMinutes: Number(interval),
          snoozeMinutes: Number(snooze),
          maxSnoozes: Number(maxSnoozes),
          characterSize: size,
          remindersEnabled: enabled,
          activeHours: hours,
          activeDays: days,
          screenPosition: position,
          selectedAvatar,
          customAvatar,
          messages
        })
      }}
    >
      <header>
        <div className="settings-brand">
          <img src={logo} alt="" width="32" height="32" draggable={false} />
          <h1>Water Assistant settings</h1>
        </div>
        <button
          type="button"
          className="secondary minimize-settings"
          aria-label="Minimize settings"
          title="Minimize. Restore from the Dock, taskbar, or tray Settings menu."
          disabled={busy || loginBusy || avatarBusy}
          onClick={() => void minimizeSettings()}
        >
          <span aria-hidden="true">-</span>
        </button>
      </header>
      <fieldset disabled={busy || loginBusy || avatarBusy}>
        <label className="toggle">
          Launch at login
          <input
            type="checkbox"
            checked={login?.openAtLogin ?? false}
            disabled={!login?.available}
            onChange={(event) => void changeLogin(event.target.checked)}
            aria-describedby="login-help"
          />
        </label>
        <p className="muted" id="login-help">
          {!login
            ? 'Reading system startup settings…'
            : !login.available
              ? 'Available after installation, not in development or an isolated test profile.'
              : login.needsApproval
                ? 'Allow Water Assistant in system Login Items (macOS) or Startup apps (Windows).'
                : 'Off by default. Changes apply immediately in system settings; starts quietly in the tray.'}
        </p>
        <label className="toggle">
          Water reminders
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        </label>
        <div className="settings-row">
          <label>
            Every (minutes)
            <input
              type="number"
              min="1"
              max="1440"
              step="1"
              required
              value={interval}
              onChange={(e) => setInterval(e.target.value)}
            />
          </label>
          <label>
            Snooze (minutes)
            <input
              type="number"
              min="1"
              max="240"
              step="1"
              required
              value={snooze}
              onChange={(e) => setSnooze(e.target.value)}
            />
          </label>
        </div>
        <label>
          Allowed snoozes
          <input
            type="number"
            min="0"
            max={MAX_SNOOZES}
            step="1"
            required
            value={maxSnoozes}
            onChange={(event) => setMaxSnoozes(event.target.value)}
            aria-describedby="snooze-limit-help"
          />
        </label>
        <p className="muted" id="snooze-limit-help">
          Per reminder cycle (0–{MAX_SNOOZES}). The next attempt after this limit must be confirmed
          instead. Set 0 to refuse every snooze.
        </p>
        <label>
          Avatar
          <select
            value={selectedAvatar === 'custom' ? customAvatar?.id : 'my-pet'}
            onChange={(event) => {
              const value = event.target.value
              setConfirmDelete(false)
              if (value === 'my-pet') {
                setSelectedAvatar('my-pet')
              } else {
                const avatar = avatars.find((saved) => saved.id === value)
                if (!avatar) {
                  onError(new Error('The selected avatar is not available. Reopen Settings.'))
                  return
                }
                setCustomAvatar(avatar)
                setSelectedAvatar('custom')
              }
            }}
          >
            <option value="my-pet">My Avatar</option>
            {avatars.map((avatar) => (
              <option key={avatar.id} value={avatar.id}>
                {avatar.name} (custom)
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="secondary" onClick={() => void uploadAvatar()}>
          {avatarBusy ? 'Working…' : 'Upload sprite sheet PNG'}
        </button>
        {selectedAvatar === 'custom' &&
          customAvatar &&
          (confirmDelete ? (
            <div role="group" aria-label="Confirm avatar deletion">
              <p>
                Delete “{customAvatar.name}”? This removes the saved copy immediately, not your
                original PNG.
              </p>
              <button type="button" className="secondary" onClick={() => void deleteAvatar()}>
                Delete avatar permanently
              </button>
              <button type="button" className="secondary" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className="secondary" onClick={() => setConfirmDelete(true)}>
              Delete selected avatar
            </button>
          ))}
        <p className="muted">
          One transparent PNG, 8 columns × 6 rows, with square 128–512px cells (1024 × 768 to 4096 ×
          3072; up to 16 MiB). Rows: idle (4), walk (8), wave-bottle (8), nod (6), celebrate (8),
          angry (6). Frames go left to right; unused cells are ignored. Walking should face left;
          other actions face the viewer. Save to apply.
        </p>
        <label>
          Character size <span className="muted">{getAvatarSize(size)}px</span>
          <input
            type="range"
            min="80"
            max="180"
            value={size}
            aria-valuetext={`${getAvatarSize(size)} pixels`}
            onChange={(e) => setSize(Number(e.target.value))}
          />
        </label>
        <label className="toggle">
          Only during active hours
          <input
            type="checkbox"
            checked={hours.enabled}
            onChange={(e) => setHours({ ...hours, enabled: e.target.checked })}
          />
        </label>
        <div className="settings-row">
          <label>
            From
            <input
              type="time"
              required
              disabled={!hours.enabled}
              value={hours.start}
              onChange={(e) => setHours({ ...hours, start: e.target.value })}
            />
          </label>
          <label>
            Until
            <input
              type="time"
              required
              disabled={!hours.enabled}
              value={hours.end}
              onChange={(e) => setHours({ ...hours, end: e.target.value })}
            />
          </label>
        </div>
        <p className="muted">Local time · overnight hours supported</p>
        <div role="group" aria-label="Active days">
          <p>Active days</p>
          <div className="day-picker">
            {DAYS.map(({ day, label }) => (
              <button
                key={day}
                type="button"
                aria-pressed={days.includes(day)}
                onClick={() =>
                  setDays(
                    days.includes(day)
                      ? days.filter((value) => value !== day)
                      : [...days, day].sort()
                  )
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label>
          Screen position
          <select
            value={position.side}
            onChange={(event) => {
              const side = event.target.value
              if (side === 'left' || side === 'right') setPosition({ side, x: null, y: null })
            }}
          >
            <option value="right">Bottom right · enter from right</option>
            <option value="left">Bottom left · enter from left</option>
          </select>
        </label>
        <details>
          <summary>Reminder messages</summary>
          <div className="message-fields">
            {MESSAGE_FIELDS.map(([key, label]) => (
              <label key={key}>
                {label}
                <textarea
                  required
                  maxLength={160}
                  value={messages[key]}
                  onChange={(event) => setMessages({ ...messages, [key]: event.target.value })}
                />
              </label>
            ))}
          </div>
          <p className="muted">Use {'{snoozeMinutes}'} for the duration of the last snooze.</p>
        </details>
        <button
          type="button"
          className="secondary"
          disabled={!canRemind || !enabled}
          onClick={onRemind}
        >
          Remind me now
        </button>
        <div className="settings-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
          <button type="submit">Save</button>
        </div>
      </fieldset>
    </form>
  )
}
