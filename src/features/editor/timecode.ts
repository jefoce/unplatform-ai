function two(value: number): string {
  return String(value).padStart(2, '0')
}

/** `mm:ss:ff`, the usual editing clock. */
export function timecode(timeSec: number, fps: number): string {
  const frames = Math.floor(timeSec * fps + 0.001)
  const seconds = Math.floor(frames / fps)

  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}:${two(frames % fps)}`
}
