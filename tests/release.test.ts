import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { preparePreviewRelease } from '../scripts/prepare-release.ts'

const version = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
).version
const tag = `v${version}`

function fixture(t: { after: (cleanup: () => void) => void }): {
  directory: string
  installers: string[]
} {
  const directory = mkdtempSync(join(tmpdir(), 'water-assistant-release-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const installers: string[] = []
  for (const platform of ['mac', 'windows']) {
    for (const arch of ['arm64', 'x64']) {
      writeFileSync(
        join(directory, `status-${platform}-${arch}.json`),
        JSON.stringify({ platform, arch, signed: false })
      )
      const names =
        platform === 'mac'
          ? ['dmg', 'zip'].map(
              (extension) => `water-assistant-${version}-${arch}-unsigned.${extension}`
            )
          : [`water-assistant-${version}-windows-${arch}-unsigned-setup.exe`]
      for (const filename of names) {
        writeFileSync(join(directory, filename), `fixture:${filename}`)
        installers.push(filename)
      }
    }
  }
  return { directory, installers: installers.sort() }
}

test('prepares exact SHA-256 checksums and current preview download links without publishing', async (t) => {
  const { directory, installers } = fixture(t)
  await preparePreviewRelease(directory, tag)
  const checksums = readFileSync(join(directory, 'SHA256SUMS.txt'), 'utf8').trim().split('\n')
  assert.deepEqual(
    checksums,
    installers.map(
      (filename) =>
        `${createHash('sha256').update(`fixture:${filename}`).digest('hex')}  ${filename}`
    )
  )
  const notes = readFileSync(join(directory, 'RELEASE_NOTES.md'), 'utf8')
  assert.match(notes, /unsigned preview/i)
  assert.match(notes, /single-PNG custom avatar/i)
  for (const filename of installers) {
    assert(notes.includes(`/releases/download/${tag}/${filename}`))
  }
})

test('requires a matching version tag and every expected native build', async (t) => {
  const { directory } = fixture(t)
  await assert.rejects(preparePreviewRelease(directory, 'v999.0.0'), /tag must match/)
  rmSync(join(directory, 'status-windows-arm64.json'))
  await assert.rejects(preparePreviewRelease(directory, tag), /All four native/)
})

test('rejects mislabeled build status, missing installers and unexpected installer names', async (t) => {
  const { directory, installers } = fixture(t)
  writeFileSync(
    join(directory, 'status-mac-arm64.json'),
    JSON.stringify({ platform: 'mac', arch: 'x64', signed: false })
  )
  await assert.rejects(preparePreviewRelease(directory, tag), /Invalid unsigned-preview/)
  writeFileSync(
    join(directory, 'status-mac-arm64.json'),
    JSON.stringify({ platform: 'mac', arch: 'arm64', signed: false })
  )
  writeFileSync(join(directory, 'unrelated.zip'), 'unrelated')
  await assert.rejects(preparePreviewRelease(directory, tag), /exactly six unsigned installers/)
  rmSync(join(directory, 'unrelated.zip'))
  rmSync(join(directory, installers[0]))
  await assert.rejects(preparePreviewRelease(directory, tag), /exactly six unsigned installers/)
})

test('rejects empty artifacts rather than generating success-shaped checksums', async (t) => {
  const { directory, installers } = fixture(t)
  writeFileSync(join(directory, installers[0]), '')
  await assert.rejects(preparePreviewRelease(directory, tag), /non-empty regular file/)
})
