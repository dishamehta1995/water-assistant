import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const targets = [
  { platform: 'mac', arch: 'arm64' },
  { platform: 'mac', arch: 'x64' },
  { platform: 'windows', arch: 'arm64' },
  { platform: 'windows', arch: 'x64' }
] as const

export async function preparePreviewRelease(directory: string, tag: string): Promise<void> {
  const { name, version }: { name: string; version: string } = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8')
  )
  if (tag !== `v${version}`) throw new Error('Release tag must match the package version.')
  const files = await readdir(directory)
  const expectedStatuses = targets.map(({ platform, arch }) => `status-${platform}-${arch}.json`)
  const statuses = files.filter((file) => /^status-.*\.json$/.test(file))
  if (
    statuses.length !== targets.length ||
    expectedStatuses.some((filename) => !statuses.includes(filename))
  ) {
    throw new Error('All four native build status files are required.')
  }
  for (const { platform, arch } of targets) {
    const status: unknown = JSON.parse(
      await readFile(join(directory, `status-${platform}-${arch}.json`), 'utf8')
    )
    if (
      typeof status !== 'object' ||
      status === null ||
      !('platform' in status) ||
      status.platform !== platform ||
      !('arch' in status) ||
      status.arch !== arch ||
      !('signed' in status) ||
      status.signed !== false
    ) {
      throw new Error(`Invalid unsigned-preview build status for ${platform}/${arch}.`)
    }
  }
  const expected = targets
    .flatMap(({ platform, arch }) =>
      platform === 'mac'
        ? ['dmg', 'zip'].map((extension) => `${name}-${version}-${arch}-unsigned.${extension}`)
        : [`${name}-${version}-windows-${arch}-unsigned-setup.exe`]
    )
    .sort()
  const installers = files.filter((filename) => /\.(dmg|zip|exe)$/i.test(filename)).sort()
  if (
    installers.length !== expected.length ||
    installers.some((filename, index) => filename !== expected[index])
  ) {
    throw new Error('Expected exactly six unsigned installers for the current version and targets.')
  }
  let notes = await readFile(new URL('../RELEASE_NOTES.md', import.meta.url), 'utf8')
  if (!notes.startsWith(`# Water Assistant ${version} `)) {
    throw new Error('Update RELEASE_NOTES.md to match the package version.')
  }
  const checksums: string[] = []
  for (const filename of expected) {
    const path = join(directory, filename)
    const file = await lstat(path)
    if (!file.isFile() || file.isSymbolicLink() || file.size === 0) {
      throw new Error(`Installer must be a non-empty regular file: ${filename}`)
    }
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(path)) hash.update(chunk)
    checksums.push(`${hash.digest('hex')}  ${filename}`)
  }
  const base = `https://github.com/dishamehta1995/water-assistant/releases/download/${encodeURIComponent(tag)}`
  notes += '\n## Downloads\n\n'
  notes += expected
    .map((filename) => `- [${filename}](${base}/${encodeURIComponent(filename)})`)
    .join('\n')
  notes += `\n- [SHA256SUMS.txt](${base}/SHA256SUMS.txt)\n`
  await writeFile(join(directory, 'SHA256SUMS.txt'), `${checksums.join('\n')}\n`)
  await writeFile(join(directory, 'RELEASE_NOTES.md'), notes)
}

const entry = process.argv[1]
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) {
  const [, , directory, tag] = process.argv
  if (!directory || !tag) {
    throw new Error('Usage: npm run release:prepare -- <artifact-directory> v<package-version>')
  }
  await preparePreviewRelease(resolve(directory), tag)
  console.log('Prepared unsigned-preview release notes and SHA256SUMS.txt. Nothing was published.')
}
