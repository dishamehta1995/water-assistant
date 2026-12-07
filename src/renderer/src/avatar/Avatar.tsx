import type { ComponentType, CSSProperties } from 'react'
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
  const Character = avatars[avatar]
  if (animation === 'hidden') return <></>
  return (
    <div
      className="avatar-drag"
      data-interactive
      role="img"
      aria-label={`Water Pet, ${animation}. Drag to move.`}
      title="Drag me anywhere"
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
