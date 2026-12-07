import { useCallback, useEffect, useRef, useState } from 'react'
import type { CharacterProps } from './Avatar'
import { frameIndexAt } from './frame-timing'
import { MY_PET_SEQUENCES, walkingAnchor } from './my-pet'

export function FrameAvatar({
  animation,
  phaseStartedAt,
  phaseDuration,
  side,
  onError
}: CharacterProps): React.JSX.Element {
  const sequence = MY_PET_SEQUENCES[animation]
  const walking = animation === 'walk-in' || animation === 'walk-out'
  const [offsets, setOffsets] = useState<readonly number[]>([])
  const [frame, setFrame] = useState(() =>
    frameIndexAt(
      sequence,
      Date.now() - phaseStartedAt,
      phaseDuration,
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  )
  const errorReported = useRef(false)
  const images = useRef<(HTMLImageElement | null)[]>([])
  const reportFailure = useCallback(() => {
    if (errorReported.current) return
    errorReported.current = true
    onError(new Error(`Could not load My Pet's ${animation} animation. Check the avatar files.`))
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
      images.current.map((image) =>
        image ? image.decode() : Promise.reject(new Error('An avatar frame was not mounted.'))
      )
    )
      .then(() => {
        if (!active) return
        if (walking) {
          const anchors = images.current.map((image) => {
            if (!image) throw new Error('A walking frame was not mounted.')
            return walkingAnchor(image)
          })
          setOffsets(anchors.map((anchor) => anchors[0] - anchor))
        }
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
  }, [sequence, phaseStartedAt, phaseDuration, reportFailure, walking])

  const mirror = walking && (animation === 'walk-in' ? side === 'left' : side === 'right')
  return (
    <div className={`frame-avatar${mirror ? ' is-mirrored' : ''}`} aria-hidden="true">
      {sequence.frames.map((source, index) => (
        <img
          key={source}
          ref={(image) => {
            images.current[index] = image
          }}
          className={index === frame ? 'is-current' : undefined}
          style={walking ? { transform: `translateX(${offsets[index] ?? 0}%)` } : undefined}
          src={source}
          alt=""
          draggable={false}
          decoding="sync"
          loading="eager"
          onError={reportFailure}
        />
      ))}
    </div>
  )
}
