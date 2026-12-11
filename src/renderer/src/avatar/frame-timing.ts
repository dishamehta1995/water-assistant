export interface SpriteFrame {
  source: string
  row: number
  column: number
}

export interface FrameSequence {
  frames: readonly (string | SpriteFrame)[]
  frameDurationMs: number
  loop: boolean
}

export function frameDuration(sequence: FrameSequence, phaseDuration: number): number {
  if (sequence.frames.length === 0) throw new Error('An avatar sequence must contain frames.')
  if (phaseDuration <= 0) return sequence.frameDurationMs
  const cycles = sequence.loop
    ? Math.max(1, Math.round(phaseDuration / (sequence.frames.length * sequence.frameDurationMs)))
    : 1
  return phaseDuration / (sequence.frames.length * cycles)
}

export function frameIndexAt(
  sequence: FrameSequence,
  elapsed: number,
  phaseDuration: number,
  reducedMotion: boolean
): number {
  const duration = frameDuration(sequence, phaseDuration)
  if (reducedMotion) return 0
  if (phaseDuration > 0 && elapsed >= phaseDuration) return sequence.frames.length - 1
  const index = Math.floor(Math.max(0, elapsed) / duration)
  return sequence.loop
    ? index % sequence.frames.length
    : Math.min(index, sequence.frames.length - 1)
}
