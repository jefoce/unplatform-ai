/** Loudness of a new stretch at a place, while it takes over from the one before. */
function riseAt(at: number, overlap: number): number {
  return Math.min(1, (at + 0.5) / overlap)
}

interface JoinerParams {
  overlap: number

  /** Channels of every part, one after the other. */
  channels: number
}

/**
 * Joins stretches of sound that share a little with their neighbors. One fades into the next,
 * so no joint can be heard. Only the shared end stays in memory.
 */
export class SoundJoiner {
  private readonly channels: number
  private readonly overlap: number
  private tail: Float32Array[] | null = null

  constructor(params: JoinerParams) {
    this.channels = params.channels
    this.overlap = params.overlap
  }

  /** Takes the next stretch and returns what is finished. `isLast` also returns the end. */
  add(stretch: Float32Array, isLast: boolean): Float32Array[] {
    const { channels, overlap, tail } = this
    const length = stretch.length / channels
    const keep = isLast ? 0 : overlap
    const next: Float32Array[] = []
    const done: Float32Array[] = []

    for (let channel = 0; channel < channels; channel += 1) {
      const own = stretch.slice(channel * length, (channel + 1) * length)
      const before = tail?.[channel]

      if (before) {
        for (let at = 0; at < Math.min(overlap, length); at += 1) {
          const rise = riseAt(at, overlap)

          own[at] = (own[at] ?? 0) * rise + (before[at] ?? 0) * (1 - rise)
        }
      }

      done.push(own.subarray(0, length - keep))
      next.push(own.slice(length - keep))
    }

    this.tail = next

    return done
  }
}

/** The last part becomes what the others leave, so all parts together are the original sound. */
export function giveRestToLast(parts: Float32Array, original: Float32Array): void {
  const size = original.length
  const last = parts.length - size

  for (let at = 0; at < size; at += 1) {
    let rest = original[at] ?? 0

    for (let start = 0; start < last; start += size) {
      rest -= parts[start + at] ?? 0
    }

    parts[last + at] = rest
  }
}
