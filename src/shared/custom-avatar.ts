export const AVATAR_ACTIONS = ['idle', 'walk', 'wave-bottle', 'nod', 'celebrate', 'angry'] as const
export type AvatarAction = (typeof AVATAR_ACTIONS)[number]
export type AvatarFrames = Record<AvatarAction, string[]>
export type AvatarContent =
  { kind: 'frames'; frames: AvatarFrames } | { kind: 'sprite-sheet'; source: string }

export const SPRITE_COLUMNS = 8
export const SPRITE_ROWS = 6
export const SPRITE_LAYOUT = {
  idle: { row: 0, count: 4, frameDurationMs: 600, loop: true },
  walk: { row: 1, count: 8, frameDurationMs: 60, loop: true },
  'wave-bottle': { row: 2, count: 8, frameDurationMs: 125, loop: false },
  nod: { row: 3, count: 6, frameDurationMs: 230, loop: false },
  celebrate: { row: 4, count: 8, frameDurationMs: 225, loop: false },
  angry: { row: 5, count: 6, frameDurationMs: 180, loop: true }
} as const

export function validateSpriteDimensions(width: number, height: number): void {
  const cellSize = width / SPRITE_COLUMNS
  if (
    !Number.isInteger(cellSize) ||
    cellSize < 128 ||
    cellSize > 512 ||
    height !== cellSize * SPRITE_ROWS
  ) {
    throw new Error(
      'Use an 8-column, 6-row sprite sheet with square 128–512px cells (1024 × 768 to 4096 × 3072).'
    )
  }
}

export interface CustomAvatar {
  id: string
  name: string
}

export const MAX_AVATAR_BYTES = 16 * 1024 * 1024
export const MAX_FRAME_BYTES = 1024 * 1024
export const MAX_ACTION_FRAMES = 60

export function validateCustomAvatar(value: unknown): CustomAvatar | null {
  if (value === undefined || value === null) return null
  if (
    typeof value !== 'object' ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.id) ||
    !('name' in value) ||
    typeof value.name !== 'string' ||
    value.name.trim().length === 0 ||
    value.name.length > 100
  ) {
    throw new Error('Invalid custom avatar.')
  }
  return { id: value.id, name: value.name.trim() }
}
