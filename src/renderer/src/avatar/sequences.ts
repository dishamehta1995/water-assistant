import { SPRITE_LAYOUT } from '../../../shared/custom-avatar.ts'
import type { AvatarAction, AvatarContent } from '../../../shared/custom-avatar'
import type { AvatarAnimation } from './engine'
import type { FrameSequence } from './frame-timing'

export function createAvatarSequences(
  content: AvatarContent
): Record<Exclude<AvatarAnimation, 'hidden'>, FrameSequence> {
  const sequence = (action: AvatarAction): FrameSequence => {
    const layout = SPRITE_LAYOUT[action]
    return {
      frames:
        content.kind === 'frames'
          ? content.frames[action]
          : Array.from({ length: layout.count }, (_, column) => ({
              source: content.source,
              row: layout.row,
              column
            })),
      frameDurationMs: layout.frameDurationMs,
      loop: layout.loop
    }
  }
  const walk = sequence('walk')
  return {
    'walk-in': walk,
    'walk-out': walk,
    idle: sequence('idle'),
    'wave-bottle': sequence('wave-bottle'),
    nod: sequence('nod'),
    celebrate: sequence('celebrate'),
    angry: sequence('angry')
  }
}

export function shouldMirrorWalking(animation: AvatarAnimation, side: 'left' | 'right'): boolean {
  return (
    (animation === 'walk-in' && side === 'left') || (animation === 'walk-out' && side === 'right')
  )
}
