import { useEffect, useRef } from 'react'
import type { ComponentType, CSSProperties, PointerEvent } from 'react'
import type { Preferences } from '../../../shared/contracts'
import type { AvatarAnimation } from './engine'
import { getAvatarSize } from './engine'
import { FrameAvatar } from './FrameAvatar'

export interface CharacterProps {
  animation: Exclude<AvatarAnimation, 'hidden'>
  phaseStartedAt: number
  phaseDuration: number
  side: Preferences['screenPosition']['side']
  onError: (error: Error) => void
}

function Droplet({ animation }: CharacterProps): React.JSX.Element {
  return (
    <div className={`droplet avatar-${animation}`}>
      <div className="droplet-body">
        <div className="shine" />
        <div className="eyes">
          <span />
          <span />
        </div>
        <div className="cheeks">
          <span />
          <span />
        </div>
        <div className="mouth" />
      </div>
      <div className="free-arm" aria-hidden="true" />
      <div className="bottle-arm" aria-hidden="true">
        <div className="hand">
          <div className="water-bottle">
            <span />
          </div>
        </div>
      </div>
      <div className="feet" aria-hidden="true">
        <span />
        <span />
      </div>
      <span className="sparkle sparkle-left" aria-hidden="true">
        ✦
      </span>
      <span className="sparkle sparkle-right" aria-hidden="true">
        ✦
      </span>
    </div>
  )
}

// Each avatar owns its visuals; reminder timing never enters an avatar component.
const avatars: Record<Preferences['selectedAvatar'], ComponentType<CharacterProps>> = {
  droplet: Droplet,
  'my-pet': FrameAvatar
}

export function Avatar({
  avatar,
  animation,
  size,
  phaseStartedAt,
  phaseDuration,
  side,
  onError
}: {
  avatar: Preferences['selectedAvatar']
  animation: AvatarAnimation
  size: number
  phaseStartedAt: number
  phaseDuration: number
  side: Preferences['screenPosition']['side']
  onError: (error: Error) => void
}): React.JSX.Element {
  const dragPointer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (dragPointer.current !== null) {
        dragPointer.current = null
        void window.waterAssistant.endDrag().catch(onError)
      }
    },
    [onError]
  )

  function dragFailed(failure: unknown): void {
    dragPointer.current = null
    void window.waterAssistant.endDrag().catch(onError)
    onError(
      failure instanceof Error
        ? failure
        : new Error('Could not move Water Assistant.', { cause: failure })
    )
  }

  function startDrag(event: PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragPointer.current = event.pointerId
    void window.waterAssistant.startDrag({ x: event.screenX, y: event.screenY }).catch(dragFailed)
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>): void {
    if (dragPointer.current !== event.pointerId) return
    void window.waterAssistant.moveDrag({ x: event.screenX, y: event.screenY }).catch(dragFailed)
  }

  function endDrag(event: PointerEvent<HTMLDivElement>): void {
    if (dragPointer.current !== event.pointerId) return
    dragPointer.current = null
    const bounds = event.currentTarget.getBoundingClientRect()
    window.waterAssistant.setInteractive(
      event.type === 'pointerup' &&
        event.clientX >= bounds.left &&
        event.clientX <= bounds.right &&
        event.clientY >= bounds.top &&
        event.clientY <= bounds.bottom
    )
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    void window.waterAssistant.endDrag().catch(onError)
  }

  const Character = avatars[avatar]
  if (animation === 'hidden') return <></>
  return (
    <div
      className="avatar-drag"
      data-interactive
      role="img"
      aria-label={`Water Assistant, ${animation}. Drag to move.`}
      title="Drag me anywhere"
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      style={{ '--pet-size': `${getAvatarSize(avatar, size)}px` } as CSSProperties}
    >
      <Character
        key={`${animation}:${phaseStartedAt}`}
        animation={animation}
        phaseStartedAt={phaseStartedAt}
        phaseDuration={phaseDuration}
        side={side}
        onError={onError}
      />
      {avatar === 'droplet' && <div className="pet-shadow" />}
    </div>
  )
}
