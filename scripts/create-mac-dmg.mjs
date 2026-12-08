import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'darwin') throw new Error('DMG creation requires macOS.')
const arch = process.argv[2] ?? 'universal'
if (!['universal', 'arm64', 'x64'].includes(arch)) {
  throw new Error('Choose universal, arm64, or x64.')
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const app = join(root, 'dist', arch === 'x64' ? 'mac' : `mac-${arch}`, 'Water Assistant.app')
const info = JSON.parse(
  execFileSync('plutil', ['-convert', 'json', '-o', '-', join(app, 'Contents/Info.plist')], {
    encoding: 'utf8'
  })
)
if (
  info.CFBundleIdentifier !== 'io.github.dishamehta1995.waterassistant' ||
  info.CFBundleDisplayName !== 'Water Assistant'
) {
  throw new Error('Build Water Assistant with the current electron-builder configuration first.')
}
execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
const signature = spawnSync('codesign', ['--display', '--verbose=4', app], {
  encoding: 'utf8'
})
if (signature.error) throw signature.error
if (signature.status !== 0) throw new Error(signature.stderr)
const signed = signature.stderr.includes('Authority=Developer ID Application:')
const { name } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const output = join(
  root,
  'dist',
  `${name}-${info.CFBundleShortVersionString}-${arch}${signed ? '' : '-unsigned'}.dmg`
)
const staging = mkdtempSync(join(tmpdir(), 'water-assistant-dmg-'))
try {
  execFileSync('ditto', [app, join(staging, 'Water Assistant.app')])
  symlinkSync('/Applications', join(staging, 'Applications'))
  cpSync(join(app, 'Contents/Resources/icon.icns'), join(staging, '.VolumeIcon.icns'))
  execFileSync('SetFile', ['-a', 'C', staging])
  if (!signed) console.warn('Local test DMG only: the app has no Developer ID signature.')
  execFileSync(
    'hdiutil',
    [
      'create',
      '-ov',
      '-format',
      'UDZO',
      '-volname',
      `Water Assistant ${info.CFBundleShortVersionString}`,
      '-srcfolder',
      staging,
      output
    ],
    { stdio: 'inherit' }
  )
  console.log(`Created ${output}`)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
