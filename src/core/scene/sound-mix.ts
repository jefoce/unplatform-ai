/** A clip as left and right. */
export type StereoMix = readonly [left: Float32Array, right: Float32Array]

interface MixParams {
  mix: StereoMix

  /** Samples of a sound, one row per channel, at the rate of the mix. */
  channels: readonly Float32Array[]
  sampleRate: number

  /** Seconds of the clip and of the sound at which it starts, and how long it is heard. */
  start: number
  from: number
  seconds: number
}

/** Left, right, center, bass, left behind, right behind. */
const SURROUND_CHANNELS = 6
const SHARE = Math.SQRT1_2

/** Which channels are heard on each side, and how loud. The same as browsers do it. */
function sidesOf(channels: readonly Float32Array[]): [Float32Array, number][][] {
  const [first, second = first, center, , behindLeft, behindRight] = channels

  if (!first || !second) {
    return [[], []]
  }

  if (channels.length === SURROUND_CHANNELS && center && behindLeft && behindRight) {
    return [
      [
        [first, 1],
        [center, SHARE],
        [behindLeft, SHARE],
      ],
      [
        [second, 1],
        [center, SHARE],
        [behindRight, SHARE],
      ],
    ]
  }

  return [[[first, 1]], [[second, 1]]]
}

/**
 * Adds the heard part of a sound to the clip. It keeps nothing, so two hundred
 * speakers need no more memory than one.
 */
export function mixIn(params: MixParams): void {
  const { mix, channels, sampleRate, start, from, seconds } = params
  const at = Math.round(start * sampleRate)
  const first = Math.round(from * sampleRate)
  const length = Math.round(seconds * sampleRate)

  for (const [side, sources] of sidesOf(channels).entries()) {
    const target = mix[side as 0 | 1]

    for (const [source, share] of sources) {
      const end = Math.min(length, target.length - at, source.length - first)

      for (let index = 0; index < end; index += 1) {
        target[at + index] = (target[at + index] ?? 0) + (source[first + index] ?? 0) * share
      }
    }
  }
}
