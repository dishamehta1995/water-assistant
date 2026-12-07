import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { frameIndexAt } from '../src/renderer/src/avatar/frame-timing.ts'
import type { FrameSequence } from '../src/renderer/src/avatar/frame-timing.ts'
import { DEFAULT_PREFERENCES, validatePreferences } from '../src/shared/preferences.ts'
import { getAvatarSize } from '../src/renderer/src/avatar/engine.ts'

const loop: FrameSequence = {
  frames: ['one', 'two', 'three', 'four'],
  frameDurationMs: 100,
  loop: true
}

test('My Pet is visibly doubled at existing size settings without enlarging Droplet', () => {
  assert.equal(getAvatarSize('my-pet', 120), 240)
  assert.equal(getAvatarSize('my-pet', 180), 360)
  assert.equal(getAvatarSize('droplet', 120), 120)
  assert.equal(getAvatarSize('droplet', 180), 180)
})

test('looping playback wraps and resumes at wall-clock progress instead of restarting', () => {
  assert.equal(frameIndexAt(loop, -20, 0, false), 0)
  assert.equal(frameIndexAt(loop, 99, 0, false), 0)
  assert.equal(frameIndexAt(loop, 100, 0, false), 1)
  assert.equal(frameIndexAt(loop, 399, 0, false), 3)
  assert.equal(frameIndexAt(loop, 400, 0, false), 0)
  assert.equal(frameIndexAt(loop, 1050, 0, false), 2)
})

test('one-shot playback fits the main-process phase and holds its final frame', () => {
  const once = { ...loop, loop: false }
  assert.equal(frameIndexAt(once, 299, 1200, false), 0)
  assert.equal(frameIndexAt(once, 300, 1200, false), 1)
  assert.equal(frameIndexAt(once, 900, 1200, false), 3)
  assert.equal(frameIndexAt(once, 1200, 1200, false), 3)
  assert.equal(frameIndexAt(once, 10000, 1200, false), 3)
  assert.equal(frameIndexAt(once, 200, 0, false), 2)
})

test('reduced motion freezes playback and an empty sequence fails explicitly', () => {
  assert.equal(frameIndexAt(loop, 1050, 0, true), 0)
  assert.equal(frameIndexAt({ ...loop, loop: false }, 1050, 1200, true), 0)
  assert.throws(() => frameIndexAt({ ...loop, frames: [] }, 0, 0, false), /must contain frames/)
})

test('preferences accept My Pet without changing the existing Droplet selection', () => {
  assert.equal(
    validatePreferences({ ...DEFAULT_PREFERENCES, selectedAvatar: 'my-pet' }).selectedAvatar,
    'my-pet'
  )
  assert.equal(validatePreferences(DEFAULT_PREFERENCES).selectedAvatar, 'droplet')
})

test('the numbered avatar pack contains forty consistent RGBA PNG frames', () => {
  const root = new URL('../src/renderer/src/assets/avatars/my-pet/', import.meta.url)
  const counts = { idle: 4, walk: 8, 'wave-bottle': 8, nod: 6, celebrate: 8, angry: 6 }
  for (const [directory, count] of Object.entries(counts)) {
    const folder = new URL(`${directory}/`, root)
    const names = readdirSync(folder)
      .filter((name) => /^\d{3}\.png$/.test(name))
      .sort()
    assert.equal(names.length, count, `${directory} frame count`)
    for (let index = 0; index < count; index++) {
      assert.equal(names[index], `${String(index + 1).padStart(3, '0')}.png`)
      const image = readFileSync(new URL(names[index], folder))
      assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
      assert.equal(image.readUInt32BE(16), 512, `${directory}/${names[index]} width`)
      assert.equal(image.readUInt32BE(20), 512, `${directory}/${names[index]} height`)
      assert.equal(image[25], 6, `${directory}/${names[index]} RGBA color type`)
    }
  }
})
