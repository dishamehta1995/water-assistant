import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import {
  AVATAR_ACTIONS,
  MAX_ACTION_FRAMES,
  MAX_AVATAR_BYTES,
  MAX_FRAME_BYTES,
  validateCustomAvatar,
  validateSpriteDimensions
} from '../shared/custom-avatar.ts'
import type { AvatarContent, AvatarFrames, CustomAvatar } from '../shared/custom-avatar'

type InspectImage = (image: Buffer) => { width: number; height: number }

export class AvatarStore {
  private readonly directory: string
  private readonly inspectImage: InspectImage

  constructor(userData: string, inspectImage: InspectImage) {
    this.directory = join(userData, 'avatars')
    this.inspectImage = inspectImage
  }

  private validateFrame(image: Buffer): void {
    if (
      image.length > MAX_FRAME_BYTES ||
      image.length < 24 ||
      image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    ) {
      throw new Error('Avatar frames must be PNG images no larger than 1 MiB each.')
    }
    if (image.readUInt32BE(16) > 1024 || image.readUInt32BE(20) > 1024) {
      throw new Error('Avatar frames must be valid PNG images up to 1024 by 1024 pixels.')
    }
    const { width, height } = this.inspectImage(image)
    if (width < 1 || height < 1 || width > 1024 || height > 1024) {
      throw new Error('Avatar frames must be valid PNG images up to 1024 by 1024 pixels.')
    }
  }

  private validateSpriteSheet(image: Buffer): void {
    if (
      image.length > MAX_AVATAR_BYTES ||
      image.length < 24 ||
      image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    ) {
      throw new Error('A sprite sheet must be a PNG image no larger than 16 MiB.')
    }
    validateSpriteDimensions(image.readUInt32BE(16), image.readUInt32BE(20))
    const { width, height } = this.inspectImage(image)
    validateSpriteDimensions(width, height)
  }

  async importSpriteSheet(path: string): Promise<CustomAvatar> {
    const file = await lstat(path)
    if (!file.isFile() || file.isSymbolicLink() || file.size > MAX_AVATAR_BYTES) {
      throw new Error('Choose a sprite-sheet PNG up to 16 MiB, not a link.')
    }
    const image = await readFile(path)
    this.validateSpriteSheet(image)
    return this.save(basename(path, extname(path)), {
      kind: 'sprite-sheet',
      source: `data:image/png;base64,${image.toString('base64')}`
    })
  }

  private async save(name: string, content: AvatarContent): Promise<CustomAvatar> {
    const avatar = { id: randomUUID(), name: name.slice(0, 100).trim() || 'Custom avatar' }
    await mkdir(this.directory, { recursive: true })
    const path = join(this.directory, `${avatar.id}.json`)
    const file = await open(path, 'wx', 0o600)
    try {
      await file.writeFile(JSON.stringify(content))
    } catch (error) {
      await file.close()
      await unlink(path)
      throw error
    }
    await file.close()
    return avatar
  }

  async load(value: unknown): Promise<AvatarContent> {
    const avatar = validateCustomAvatar(value)
    if (!avatar) throw new Error('No custom avatar was selected.')
    const path = join(this.directory, `${avatar.id}.json`)
    const info = await lstat(path)
    if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_AVATAR_BYTES * 1.4) {
      throw new Error('Invalid stored custom avatar pack.')
    }
    const stored: unknown = JSON.parse(await readFile(path, 'utf8'))
    if (typeof stored !== 'object' || stored === null) {
      throw new Error('Invalid stored custom avatar frames.')
    }
    if ('kind' in stored && stored.kind === 'sprite-sheet') {
      const source: unknown = Reflect.get(stored, 'source')
      if (typeof source !== 'string') throw new Error('Invalid stored sprite-sheet PNG.')
      const image = this.decodeSource(source)
      this.validateSpriteSheet(image)
      return { kind: 'sprite-sheet', source }
    }
    if ('kind' in stored && stored.kind !== 'frames') {
      throw new Error('Invalid stored custom avatar format.')
    }
    const valueFrames: unknown = 'kind' in stored ? Reflect.get(stored, 'frames') : stored
    if (typeof valueFrames !== 'object' || valueFrames === null) {
      throw new Error('Invalid stored custom avatar frames.')
    }
    const frames: AvatarFrames = {
      idle: [],
      walk: [],
      'wave-bottle': [],
      nod: [],
      celebrate: [],
      angry: []
    }
    let totalBytes = 0
    for (const action of AVATAR_ACTIONS) {
      const sources: unknown = Reflect.get(valueFrames, action)
      if (!Array.isArray(sources) || sources.length === 0 || sources.length > MAX_ACTION_FRAMES) {
        throw new Error(`Invalid stored ${action} frames.`)
      }
      frames[action] = sources.map((source: unknown) => {
        if (typeof source !== 'string') throw new Error(`Invalid stored ${action} image.`)
        const image = this.decodeSource(source)
        totalBytes += image.length
        if (totalBytes > MAX_AVATAR_BYTES) throw new Error('An avatar pack must not exceed 16 MiB.')
        this.validateFrame(image)
        return source
      })
    }
    return { kind: 'frames', frames }
  }

  private decodeSource(source: string): Buffer {
    if (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(source)) {
      throw new Error('Invalid stored avatar PNG image.')
    }
    return Buffer.from(source.slice('data:image/png;base64,'.length), 'base64')
  }
}
