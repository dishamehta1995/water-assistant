export interface FrameSequence {
  frames: readonly string[]
  frameDurationMs: number
  loop: boolean
}

export function frameDuration(sequence: FrameSequence, phaseDuration: number): number {
  if (sequence.frames.length === 0) throw new Error('An avatar sequence must contain frames.')
  return !sequence.loop && phaseDuration > 0
    ? phaseDuration / sequence.frames.length
    : sequence.frameDurationMs
}

export function frameIndexAt(
  sequence: FrameSequence,
  elapsed: number,
  phaseDuration: number,
  reducedMotion: boolean
): number {
  const duration = frameDuration(sequence, phaseDuration)
  if (reducedMotion) return 0
  const index = Math.floor(Math.max(0, elapsed) / duration)
  return sequence.loop
    ? index % sequence.frames.length
    : Math.min(index, sequence.frames.length - 1)
}
