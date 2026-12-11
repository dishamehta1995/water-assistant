import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { validateSpriteDimensions } from '../src/shared/custom-avatar.ts'
import { createAvatarSequences, shouldMirrorWalking } from '../src/renderer/src/avatar/sequences.ts'
import { frameIndexAt } from '../src/renderer/src/avatar/frame-timing.ts'
import type { AvatarAnimation } from '../src/renderer/src/avatar/engine'

test('the bundled sheet has a valid square-cell grid and PNG alpha channel', () => {
  const image = readFileSync(
    new URL('../src/renderer/src/assets/avatars/my-avatar.png', import.meta.url)
  )
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  validateSpriteDimensions(image.readUInt32BE(16), image.readUInt32BE(20))
  assert.equal(image[25], 6)
})

test('accepts 128–512px square cells but rejects incompatible grids and excessive sizes', () => {
  for (const size of [128, 256, 512]) validateSpriteDimensions(size * 8, size * 6)
  for (const [width, height] of [
    [512, 384],
    [1025, 768],
    [4096, 3071],
    [8192, 6144]
  ]) {
    assert.throws(() => validateSpriteDimensions(width, height), /square 128–512px cells/)
  }
})

test('maps every action to its row and valid columns, never playing unused cells', () => {
  const sequences = createAvatarSequences({ kind: 'sprite-sheet', source: 'sprite.png' })
  const expected = [
    ['idle', 0, 4],
    ['walk-in', 1, 8],
    ['wave-bottle', 2, 8],
    ['nod', 3, 6],
    ['celebrate', 4, 8],
    ['angry', 5, 6]
  ] as const
  for (const [action, row, count] of expected) {
    const sequence = sequences[action]
    assert.deepEqual(
      sequence.frames,
      Array.from({ length: count }, (_, column) => ({ source: 'sprite.png', row, column }))
    )
    assert.equal(frameIndexAt(sequence, 10_000, 1800, false), count - 1)
    assert.equal(frameIndexAt(sequence, 10_000, 1800, true), 0)
  }
  assert.equal(sequences['walk-out'], sequences['walk-in'])
})

test('only mirrors walking to match entrance/exit direction; viewer-facing actions never flip', () => {
  assert.equal(shouldMirrorWalking('walk-in', 'right'), false)
  assert.equal(shouldMirrorWalking('walk-in', 'left'), true)
  assert.equal(shouldMirrorWalking('walk-out', 'right'), true)
  assert.equal(shouldMirrorWalking('walk-out', 'left'), false)
  const actions: AvatarAnimation[] = ['hidden', 'idle', 'wave-bottle', 'nod', 'celebrate', 'angry']
  for (const action of actions) {
    for (const side of ['left', 'right'] as const) {
      assert.equal(shouldMirrorWalking(action, side), false)
    }
  }
})
