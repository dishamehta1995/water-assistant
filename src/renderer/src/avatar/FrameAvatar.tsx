import { useCallback, useEffect, useRef, useState } from 'react'
import type { CharacterProps } from './Avatar'
import { frameIndexAt } from './frame-timing'
import type { FrameSequence } from './frame-timing'
import { shouldMirrorWalking } from './sequences'
import { SPRITE_COLUMNS, SPRITE_ROWS } from '../../../shared/custom-avatar'

export function FrameAvatar({
  animation,
  phaseStartedAt,
  phaseDuration,
  side,
  onError,
  sequence
}: CharacterProps & { sequence: FrameSequence }): React.JSX.Element {
  const [frame, setFrame] = useState(() =>
    frameIndexAt(
      sequence,
      Date.now() - phaseStartedAt,
      phaseDuration,
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  )
  const errorReported = useRef(false)
  const reportFailure = useCallback(() => {
    if (errorReported.current) return
    errorReported.current = true
    onError(
      new Error(`Could not load the avatar's ${animation} animation. Check the avatar files.`)
    )
  }, [animation, onError])

  useEffect(() => {
    let active = true
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let request: number | undefined
    let previousFrame = -1
    const update = (): void => {
      const elapsed = Math.max(0, Date.now() - phaseStartedAt)
      const index = frameIndexAt(sequence, elapsed, phaseDuration, motion.matches)
      if (index !== previousFrame) {
        previousFrame = index
        setFrame(index)
      }
      if (motion.matches || (!sequence.loop && index === sequence.frames.length - 1)) return
      request = requestAnimationFrame(update)
    }
    const restart = (): void => {
      if (request !== undefined) cancelAnimationFrame(request)
      request = requestAnimationFrame(update)
    }
    void Promise.all(
      [
        ...new Set(
          sequence.frames.map((frame) => (typeof frame === 'string' ? frame : frame.source))
        )
      ].map(async (source) => {
        const image = new Image()
        image.src = source
        await image.decode()
      })
    )
      .then(() => {
        if (!active) return
        restart()
      })
      .catch((error: unknown) => {
        if (active) {
          console.error('[Water Assistant] Frame decoding failed', error)
          reportFailure()
        }
      })
    motion.addEventListener('change', restart)
    return () => {
      active = false
      if (request !== undefined) cancelAnimationFrame(request)
      motion.removeEventListener('change', restart)
    }
  }, [sequence, phaseStartedAt, phaseDuration, reportFailure])

  const mirror = shouldMirrorWalking(animation, side)
  const current = sequence.frames[Math.min(frame, sequence.frames.length - 1)]
  const sprite = typeof current !== 'string'
  return (
    <div
      className={`frame-avatar${sprite ? ' sprite-avatar' : ''}${mirror ? ' is-mirrored' : ''}`}
      aria-hidden="true"
    >
      <img
        className="is-current"
        style={
          sprite
            ? {
                width: `${SPRITE_COLUMNS * 100}%`,
                height: `${SPRITE_ROWS * 100}%`,
                left: `${-current.column * 100}%`,
                top: `${-current.row * 100}%`
              }
            : undefined
        }
        src={sprite ? current.source : current}
        alt=""
        draggable={false}
        decoding="sync"
        loading="eager"
        onError={reportFailure}
      />
    </div>
  )
}
