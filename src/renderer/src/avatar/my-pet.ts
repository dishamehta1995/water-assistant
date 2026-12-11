import spriteSheet from '../assets/avatars/my-avatar.png'
import { createAvatarSequences } from './sequences'

export const MY_PET_SEQUENCES = createAvatarSequences({
  kind: 'sprite-sheet',
  source: spriteSheet
})

let preload: Promise<void> | undefined

export function preloadDefaultAvatar(): Promise<void> {
  preload ??= (async () => {
    const image = new Image()
    image.src = spriteSheet
    await image.decode()
  })()
  return preload
}
