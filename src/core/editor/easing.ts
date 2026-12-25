/**
 * Slow start, slow end. Speed and acceleration are zero on both sides, so the eye sees no jerk.
 */
export function glide(share: number): number {
  return share ** 3 * (10 - 15 * share + 6 * share ** 2)
}

/** The same curve as an ffmpeg expression. */
export function glideText(share: string): string {
  return `(pow(${share},3)*(10-15*${share}+6*pow(${share},2)))`
}
