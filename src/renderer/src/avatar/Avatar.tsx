import type { ComponentType, CSSProperties } from 'react'
import type { Preferences } from '../../../shared/contracts'
import type { AvatarAnimation } from './engine'

interface CharacterProps {
  animation: AvatarAnimation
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
  droplet: Droplet
}

export function Avatar({
  avatar,
  animation,
  size
}: {
  avatar: Preferences['selectedAvatar']
  animation: AvatarAnimation
  size: number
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
      style={{ '--pet-size': `${size}px` } as CSSProperties}
    >
      <Character animation={animation} />
      <div className="pet-shadow" />
    </div>
  )
}
