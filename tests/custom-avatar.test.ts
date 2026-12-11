import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { AvatarStore } from '../src/main/avatars.ts'
import { MAX_AVATAR_BYTES } from '../src/shared/custom-avatar.ts'
import type { AvatarFrames } from '../src/shared/custom-avatar'
import { DEFAULT_PREFERENCES, validatePreferences } from '../src/shared/preferences.ts'
import { SettingsStore } from '../src/main/settings.ts'

const spriteSheet = readFileSync(
  new URL('../src/renderer/src/assets/avatars/my-avatar.png', import.meta.url)
)
const inspectImage = (image: Buffer): { width: number; height: number } => ({
  width: image.readUInt32BE(16),
  height: image.readUInt32BE(20)
})

function fixture(t: { after: (cleanup: () => void) => void }): {
  directory: string
  store: AvatarStore
} {
  const directory = mkdtempSync(join(tmpdir(), 'water-assistant-avatar-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return { directory, store: new AvatarStore(directory, inspectImage) }
}

test('imports one sprite PNG and retains the original image after source removal and restart', async (t) => {
  const { directory, store } = fixture(t)
  const path = join(directory, 'My sprite.png')
  writeFileSync(path, spriteSheet)
  const avatar = await store.importSpriteSheet(path)
  assert.equal(avatar.name, 'My sprite')
  rmSync(path)
  const content = await new AvatarStore(directory, inspectImage).load(avatar)
  assert(content.kind === 'sprite-sheet')
  assert.deepEqual(Buffer.from(content.source.split(',')[1], 'base64'), spriteSheet)
  const settings = new SettingsStore(directory)
  const initial = settings.load(1_800_000_000_000)
  settings.save({
    ...initial,
    preferences: { ...initial.preferences, selectedAvatar: 'custom', customAvatar: avatar }
  })
  const restored = settings.load(1_900_000_000_000)
  assert.deepEqual(restored.reminder, initial.reminder)
  assert.deepEqual(await store.load(restored.preferences.customAvatar), content)
})

test('keeps every upload selectable with its name after restart, including duplicate names', async (t) => {
  const { directory, store } = fixture(t)
  assert.deepEqual(await store.list(), [])
  const path = join(directory, 'Favourite.png')
  writeFileSync(path, spriteSheet)
  const first = await store.importSpriteSheet(path)
  const second = await store.importSpriteSheet(path)
  assert.notEqual(first.id, second.id)
  rmSync(path)
  const restarted = new AvatarStore(directory, inspectImage)
  const saved = await restarted.list()
  assert.deepEqual(
    saved,
    [first, second].sort((a, b) => a.id.localeCompare(b.id))
  )
  for (const avatar of saved) {
    assert.equal((await restarted.load(avatar)).kind, 'sprite-sheet')
    const settings = new SettingsStore(directory)
    const initial = settings.load(1_800_000_000_000)
    settings.save({
      ...initial,
      preferences: { ...initial.preferences, selectedAvatar: 'custom', customAvatar: avatar }
    })
    assert.deepEqual(settings.load(1_800_000_000_001).preferences.customAvatar, avatar)
  }
})

test('lists older uploads with the selected name or a stable fallback', async (t) => {
  const { directory, store } = fixture(t)
  const path = join(directory, 'Earlier.png')
  writeFileSync(path, spriteSheet)
  const avatar = await store.importSpriteSheet(path)
  writeFileSync(
    join(directory, 'avatars', `${avatar.id}.json`),
    JSON.stringify(await store.load(avatar))
  )
  assert.deepEqual(await store.list(avatar), [avatar])
  assert.deepEqual(await store.list(), [
    { id: avatar.id, name: `Custom avatar (${avatar.id.slice(0, 8)})` }
  ])
})

test('reports invalid saved library metadata and refuses linked entries', async (t) => {
  const { directory, store } = fixture(t)
  const path = join(directory, 'sprite.png')
  writeFileSync(path, spriteSheet)
  const avatar = await store.importSpriteSheet(path)
  const storedPath = join(directory, 'avatars', `${avatar.id}.json`)
  writeFileSync(storedPath, JSON.stringify({ name: 123 }))
  await assert.rejects(store.list(), /Invalid custom avatar/)
  rmSync(storedPath)
  symlinkSync(path, storedPath)
  await assert.rejects(store.list(), /Invalid stored custom avatar pack/)
})

test('accepts full-resolution sheets and rejects non-square grids, directories, links and decode errors', async (t) => {
  const { directory, store } = fixture(t)
  const path = join(directory, 'sprite.png')
  const image = Buffer.from(spriteSheet)
  image.writeUInt32BE(4096, 16)
  image.writeUInt32BE(3072, 20)
  writeFileSync(path, image)
  await store.importSpriteSheet(path)
  image.writeUInt32BE(3071, 20)
  writeFileSync(path, image)
  await assert.rejects(store.importSpriteSheet(path), /square 128–512px cells/)
  writeFileSync(path, 'not a PNG')
  await assert.rejects(store.importSpriteSheet(path), /must be a PNG image/)
  await assert.rejects(store.importSpriteSheet(directory), /Choose a sprite-sheet PNG/)
  writeFileSync(path, spriteSheet)
  const link = join(directory, 'link.png')
  symlinkSync(path, link)
  await assert.rejects(store.importSpriteSheet(link), /not a link/)
  const failingDecoder = new AvatarStore(directory, () => {
    throw new Error('PNG decode failed')
  })
  await assert.rejects(failingDecoder.importSpriteSheet(path), /PNG decode failed/)
})

test('accepts the exact sprite-sheet byte limit but rejects larger files', async (t) => {
  const { directory, store } = fixture(t)
  const path = join(directory, 'sprite.png')
  const image = Buffer.alloc(MAX_AVATAR_BYTES + 1)
  spriteSheet.copy(image)
  writeFileSync(path, image.subarray(0, MAX_AVATAR_BYTES))
  const content = await store.load(await store.importSpriteSheet(path))
  assert(content.kind === 'sprite-sheet')
  assert.equal(Buffer.from(content.source.split(',')[1], 'base64').length, MAX_AVATAR_BYTES)
  writeFileSync(path, image)
  await assert.rejects(store.importSpriteSheet(path), /up to 16 MiB/)
})

test('previously saved frame packs remain readable without offering folder imports', async (t) => {
  const { directory, store } = fixture(t)
  const avatar = { id: randomUUID(), name: 'Earlier avatar' }
  const png = readFileSync(
    new URL('../src/renderer/src/assets/avatars/my-pet/idle/001.png', import.meta.url)
  )
  const source = `data:image/png;base64,${png.toString('base64')}`
  const frames: AvatarFrames = {
    idle: [source],
    walk: [source],
    'wave-bottle': [source],
    nod: [source],
    celebrate: [source],
    angry: [source]
  }
  mkdirSync(join(directory, 'avatars'))
  const path = join(directory, 'avatars', `${avatar.id}.json`)
  for (const stored of [frames, { kind: 'frames', frames }]) {
    writeFileSync(path, JSON.stringify(stored))
    assert.deepEqual(await store.load(avatar), { kind: 'frames', frames })
  }
  writeFileSync(path, JSON.stringify({ ...frames, idle: [] }))
  await assert.rejects(store.load(avatar), /Invalid stored idle frames/)
})

test('rejects traversal identifiers and corrupt persisted sprite sheets', async (t) => {
  const { directory, store } = fixture(t)
  await assert.rejects(store.load({ id: '../other', name: 'Unsafe' }), /Invalid custom avatar/)
  const imagePath = join(directory, 'sprite.png')
  writeFileSync(imagePath, spriteSheet)
  const avatar = await store.importSpriteSheet(imagePath)
  const path = join(directory, 'avatars', `${avatar.id}.json`)
  writeFileSync(
    path,
    JSON.stringify({ kind: 'sprite-sheet', source: 'https://example.com/image.png' })
  )
  await assert.rejects(store.load(avatar), /Invalid stored avatar PNG/)
  writeFileSync(path, JSON.stringify({ kind: 'sprite-sheet', source: 123 }))
  await assert.rejects(store.load(avatar), /Invalid stored sprite-sheet/)
  writeFileSync(path, JSON.stringify({ kind: 'unknown' }))
  await assert.rejects(store.load(avatar), /Invalid stored custom avatar format/)
})

test('older preferences default to the bundled avatar and custom selection needs a valid upload', () => {
  const old = { ...DEFAULT_PREFERENCES, customAvatar: undefined }
  assert.equal(validatePreferences(old).customAvatar, null)
  assert.throws(() => validatePreferences({ ...old, selectedAvatar: 'custom' }), /Upload a custom/)
  assert.throws(
    () => validatePreferences({ ...old, customAvatar: { id: 'invalid', name: 'Pet' } }),
    /Invalid custom avatar/
  )
})

test('deletes only the chosen saved copy and retains other uploads and the source PNG', async (t) => {
  const { directory, store } = fixture(t)
  const path = join(directory, 'sprite.png')
  writeFileSync(path, spriteSheet)
  const first = await store.importSpriteSheet(path)
  const second = await store.importSpriteSheet(path)
  await store.delete(first)
  const restarted = new AvatarStore(directory, inspectImage)
  assert.deepEqual(await restarted.list(), [second])
  await assert.rejects(restarted.load(first), /ENOENT/)
  assert.equal((await restarted.load(second)).kind, 'sprite-sheet')
  assert.deepEqual(readFileSync(path), spriteSheet)
})

test('deletion rejects bundled avatars, traversal, missing entries and symbolic links', async (t) => {
  const { directory, store } = fixture(t)
  await assert.rejects(store.delete(null), /No custom avatar/)
  await assert.rejects(store.delete({ id: 'my-pet', name: 'My Avatar' }), /Invalid custom avatar/)
  await assert.rejects(store.delete({ id: '../other', name: 'Unsafe' }), /Invalid custom avatar/)
  const avatar = { id: randomUUID(), name: 'Missing' }
  await assert.rejects(store.delete(avatar), /ENOENT/)
  mkdirSync(join(directory, 'avatars'))
  const source = join(directory, 'sprite.png')
  writeFileSync(source, spriteSheet)
  symlinkSync(source, join(directory, 'avatars', `${avatar.id}.json`))
  await assert.rejects(store.delete(avatar), /Invalid stored custom avatar pack/)
  assert.deepEqual(readFileSync(source), spriteSheet)
})
