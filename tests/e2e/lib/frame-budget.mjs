import { DROPPED_FRAME_MS, DROPPED_FRAME_RATIO, STRICT_P95_MS } from '../perf-limits.mjs'

/**
 * Nearest-rank p95 of a frame time sample.
 */
export function p95(values) {
  if (values.length === 0) {
    return Number.POSITIVE_INFINITY
  }

  const sorted = [...values].sort((left, right) => {
    return left - right
  })
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))

  return sorted[index]
}

/**
 * Returns the drag frame failure for a sample, or null when it passes.
 * The strict 60 Hz p95 budget is opt-in. Drops report inside CI.
 */
export function dragFrameFailure(frames, isStrict, isCi = Boolean(process.env.CI)) {
  if (frames.length === 0) {
    return 'The drag sampler collected no frames'
  }

  if (isStrict) {
    const slowest = p95(frames)

    if (slowest >= STRICT_P95_MS) {
      return `The drag p95 frame time is ${slowest.toFixed(2)} ms over ${String(frames.length)} frames`
    }

    return null
  }

  const dropped = frames.filter((ms) => {
    return ms > DROPPED_FRAME_MS
  }).length

  if (!isCi && dropped / frames.length > DROPPED_FRAME_RATIO) {
    return `The drag dropped ${String(dropped)} of ${String(frames.length)} frames over ${String(DROPPED_FRAME_MS)} ms`
  }

  return null
}
