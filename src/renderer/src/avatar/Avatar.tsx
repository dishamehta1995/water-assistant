import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import type { Preferences } from '../../../shared/contracts'
import type { AvatarContent } from '../../../shared/custom-avatar'
import type { AvatarAnimation } from './engine'
import { getAvatarSize } from './engine'
import { FrameAvatar } from './FrameAvatar'
import { MY_PET_SEQUENCES } from './my-pet'
import { createAvatarSequences } from './sequences'

export interface CharacterProps {
  animation: Exclude<AvatarAnimation, 'hidden'>
  phaseStartedAt: number
  phaseDuration: number
  side: Preferences['screenPosition']['side']
  onError: (error: Error) => void
}

export function Avatar({
  avatar,
  customContent,
  animation,
  size,
  phaseStartedAt,
  phaseDuration,
  side,
  onError
}: {
  avatar: Preferences['selectedAvatar']
  customContent: AvatarContent | null
  animation: AvatarAnimation
  size: number
  phaseStartedAt: number
  phaseDuration: number
  side: Preferences['screenPosition']['side']
  onError: (error: Error) => void
}): React.JSX.Element {
  const sequences = useMemo(
    () =>
      avatar === 'custom' && customContent
        ? createAvatarSequences(customContent)
        : MY_PET_SEQUENCES,
    [avatar, customContent]
  )
  if (animation === 'hidden' || (avatar === 'custom' && !customContent)) return <></>
  return (
    <div
      className="pet-avatar"
      role="img"
      aria-label={`Water Assistant, ${animation}.`}
      style={{ '--pet-size': `${getAvatarSize(size)}px` } as CSSProperties}
    >
      <FrameAvatar
        key={`${avatar}:${animation}:${phaseStartedAt}`}
        sequence={sequences[animation]}
        animation={animation}
        phaseStartedAt={phaseStartedAt}
        phaseDuration={phaseDuration}
        side={side}
        onError={onError}
      />
    </div>
  )
}
