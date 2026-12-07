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

const avatars: Record<Preferences['selectedAvatar'], ComponentType<CharacterProps>> = {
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
      className="pet-avatar"
      role="img"
      aria-label={`Water Assistant, ${animation}.`}
      style={{ '--pet-size': `${getAvatarSize(size)}px` } as CSSProperties}
    >
      <Character
        key={`${animation}:${phaseStartedAt}`}
        animation={animation}
        phaseStartedAt={phaseStartedAt}
        phaseDuration={phaseDuration}
        side={side}
        onError={onError}
      />
    </div>
  )
}
