/**
 * Slow start, slow end. Speed and acceleration are zero on both sides, so the eye sees no jerk.
 */
export function glide(share: number): number {
  return share ** 3 * (10 - 15 * share + 6 * share ** 2)
}

/** Softer than `glide`. For light and fades, where the eye sees brightness and not a way. */
export function soften(share: number): number {
  return share * share * (3 - 2 * share)
}

/** Up and down again inside of one part of the time, without an edge. */
export function swell(share: number): number {
  if (share <= 0 || share >= 1) {
    return 0
  }

  return Math.sin(Math.PI * share) ** 2
}

/** The glide as an ffmpeg expression. */
export function glideText(share: string): string {
  return `(pow(${share},3)*(10-15*${share}+6*pow(${share},2)))`
}
