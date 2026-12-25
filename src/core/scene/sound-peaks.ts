import { range } from 'lodash-es'

/** Loudest sample of each slice, 0 to 1, with the loudest slice of all at 1. */
export function soundPeaks(samples: Float32Array, count: number): number[] {
  const size = Math.max(1, samples.length / count)

  const peaks = range(count).map((index) => {
    const end = Math.min(samples.length, Math.floor((index + 1) * size))
    let peak = 0

    for (let at = Math.floor(index * size); at < end; at += 1) {
      peak = Math.max(peak, Math.abs(samples[at] ?? 0))
    }

    return peak
  })

  const loudest = Math.max(...peaks, 0.001)

  return peaks.map((peak) => {
    return peak / loudest
  })
}
