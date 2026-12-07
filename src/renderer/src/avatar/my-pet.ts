import idle001 from '../assets/avatars/my-pet/idle/001.png'
import idle002 from '../assets/avatars/my-pet/idle/002.png'
import idle003 from '../assets/avatars/my-pet/idle/003.png'
import idle004 from '../assets/avatars/my-pet/idle/004.png'
import walk001 from '../assets/avatars/my-pet/walk/001.png'
import walk002 from '../assets/avatars/my-pet/walk/002.png'
import walk003 from '../assets/avatars/my-pet/walk/003.png'
import walk004 from '../assets/avatars/my-pet/walk/004.png'
import walk005 from '../assets/avatars/my-pet/walk/005.png'
import walk006 from '../assets/avatars/my-pet/walk/006.png'
import walk007 from '../assets/avatars/my-pet/walk/007.png'
import walk008 from '../assets/avatars/my-pet/walk/008.png'
import wave001 from '../assets/avatars/my-pet/wave-bottle/001.png'
import wave002 from '../assets/avatars/my-pet/wave-bottle/002.png'
import wave003 from '../assets/avatars/my-pet/wave-bottle/003.png'
import wave004 from '../assets/avatars/my-pet/wave-bottle/004.png'
import wave005 from '../assets/avatars/my-pet/wave-bottle/005.png'
import wave006 from '../assets/avatars/my-pet/wave-bottle/006.png'
import wave007 from '../assets/avatars/my-pet/wave-bottle/007.png'
import wave008 from '../assets/avatars/my-pet/wave-bottle/008.png'
import nod001 from '../assets/avatars/my-pet/nod/001.png'
import nod002 from '../assets/avatars/my-pet/nod/002.png'
import nod003 from '../assets/avatars/my-pet/nod/003.png'
import nod004 from '../assets/avatars/my-pet/nod/004.png'
import nod005 from '../assets/avatars/my-pet/nod/005.png'
import nod006 from '../assets/avatars/my-pet/nod/006.png'
import celebrate001 from '../assets/avatars/my-pet/celebrate/001.png'
import celebrate002 from '../assets/avatars/my-pet/celebrate/002.png'
import celebrate003 from '../assets/avatars/my-pet/celebrate/003.png'
import celebrate004 from '../assets/avatars/my-pet/celebrate/004.png'
import celebrate005 from '../assets/avatars/my-pet/celebrate/005.png'
import celebrate006 from '../assets/avatars/my-pet/celebrate/006.png'
import celebrate007 from '../assets/avatars/my-pet/celebrate/007.png'
import celebrate008 from '../assets/avatars/my-pet/celebrate/008.png'
import angry001 from '../assets/avatars/my-pet/angry/001.png'
import angry002 from '../assets/avatars/my-pet/angry/002.png'
import angry003 from '../assets/avatars/my-pet/angry/003.png'
import angry004 from '../assets/avatars/my-pet/angry/004.png'
import angry005 from '../assets/avatars/my-pet/angry/005.png'
import angry006 from '../assets/avatars/my-pet/angry/006.png'
import type { AvatarAnimation } from './engine'
import type { FrameSequence } from './frame-timing'

const walk: FrameSequence = {
  frames: [walk001, walk002, walk003, walk004, walk005, walk006, walk007, walk008],
  frameDurationMs: 60,
  loop: true
}

export const MY_PET_SEQUENCES: Record<Exclude<AvatarAnimation, 'hidden'>, FrameSequence> = {
  'walk-in': walk,
  'walk-out': walk,
  idle: {
    frames: [idle001, idle002, idle003, idle004],
    frameDurationMs: 600,
    loop: true
  },
  'wave-bottle': {
    frames: [wave001, wave002, wave003, wave004, wave005, wave006, wave007, wave008],
    frameDurationMs: 125,
    loop: false
  },
  nod: {
    frames: [nod001, nod002, nod003, nod004, nod005, nod006],
    frameDurationMs: 230,
    loop: false
  },
  celebrate: {
    frames: [
      celebrate001,
      celebrate002,
      celebrate003,
      celebrate004,
      celebrate005,
      celebrate006,
      celebrate007,
      celebrate008
    ],
    frameDurationMs: 225,
    loop: false
  },
  angry: {
    frames: [angry001, angry002, angry003, angry004, angry005, angry006],
    frameDurationMs: 180,
    loop: true
  }
}
