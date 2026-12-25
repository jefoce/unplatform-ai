import { clamp, sortBy } from 'lodash-es'

/** Anything pinned to a moment of the clip. `at` runs from 0 to 1. */
export interface Timed {
  at: number
}

/** Keys closer than this are the same moment. */
export const SAME_MOMENT = 0.005

export interface KeySegment<T extends Timed> {
  from: T
  to: T

  /** Linear position between the two keys, 0 to 1. */
  share: number
}

export function segmentOf<T extends Timed>(keys: readonly T[], at: number): KeySegment<T> {
  const last = keys.at(-1)

  if (!last) {
    throw new Error('A track needs at least one key')
  }

  const next = keys.findIndex((key) => {
    return key.at >= at
  })

  const to = keys[next] ?? last
  const from = keys[next - 1] ?? to
  const span = to.at - from.at

  if (span <= 0) {
    return { from, to, share: 1 }
  }

  return { from, to, share: clamp((at - from.at) / span, 0, 1) }
}

/** The two keys on each side of a moment: all a smooth curve needs. */
export function keysAround<T extends Timed>(keys: readonly T[], at: number): readonly T[] {
  const next = keys.findIndex((key) => {
    return key.at >= at
  })

  if (next === -1) {
    return keys.slice(-1)
  }

  return keys.slice(Math.max(0, next - 2), next + 2)
}

export function keyAt<T extends Timed>(keys: readonly T[], at: number): T | undefined {
  return keys.find((key) => {
    return Math.abs(key.at - at) < SAME_MOMENT
  })
}

/** Puts a key in time order. It replaces a key at the same moment. */
export function withKey<T extends Timed>(keys: readonly T[], key: T): T[] {
  const others = keys.filter((other) => {
    return Math.abs(other.at - key.at) >= SAME_MOMENT
  })

  return sortBy([...others, key], 'at')
}

/** A track with one key is still, so a change replaces it. A moving track gets a key here. */
export function editTrack<T extends Timed>(keys: readonly T[], key: T): T[] {
  const [only, second] = keys

  if (only && !second) {
    return [{ ...key, at: only.at }]
  }

  return withKey(keys, key)
}

/** Removes the key at this moment. The last key always stays. */
export function withoutKey<T extends Timed>(keys: readonly T[], at: number): T[] {
  const key = keyAt(keys, at)

  if (!key || keys.length === 1) {
    return [...keys]
  }

  return keys.filter((other) => {
    return other !== key
  })
}

interface RetimeParams<T extends Timed> {
  keys: readonly T[]
  from: number
  to: number
}

/** Moves a key in time. It stops short of its neighbours, so keys never merge by accident. */
export function retimeKey<T extends Timed>(params: RetimeParams<T>): T[] {
  const { keys, from, to } = params

  const index = keys.findIndex((key) => {
    return Math.abs(key.at - from) < 0.0001
  })

  const key = keys[index]

  if (!key) {
    return [...keys]
  }

  const earliest = (keys[index - 1]?.at ?? -SAME_MOMENT) + SAME_MOMENT
  const latest = (keys[index + 1]?.at ?? 1 + SAME_MOMENT) - SAME_MOMENT

  if (earliest > latest) {
    return [...keys]
  }

  return keys.toSpliced(index, 1, { ...key, at: clamp(to, earliest, latest) })
}

type NumberKey = [at: number, values: readonly number[]]

interface CurveParams {
  keys: readonly NumberKey[]
  at: number
}

function slope(from: NumberKey | undefined, to: NumberKey | undefined): (index: number) => number {
  return (index) => {
    if (!from || !to || to[0] <= from[0]) {
      return 0
    }

    return ((to[1][index] ?? 0) - (from[1][index] ?? 0)) / (to[0] - from[0])
  }
}

/** Zero at a turning point, so a value never overshoots its keys. */
function tangent(before: number, after: number): number {
  if (before * after <= 0) {
    return 0
  }

  return (2 * before * after) / (before + after)
}

/** Smooth curve through number keys. It flows through passing keys and rests at end keys. */
export function curveAt(params: CurveParams): number[] {
  const { keys, at } = params

  const next = keys.findIndex(([time]) => {
    return time >= at
  })

  const to = keys[next] ?? keys.at(-1)
  const from = keys[next - 1]

  if (!to) {
    return []
  }

  if (next === -1 || !from) {
    return [...to[1]]
  }

  const span = to[0] - from[0]
  const t = (at - from[0]) / span
  const before = slope(keys[next - 2], from)
  const inside = slope(from, to)
  const after = slope(to, keys[next + 1])

  return to[1].map((end, index) => {
    const start = from[1][index] ?? 0
    const leave = tangent(before(index), inside(index)) * span
    const arrive = tangent(inside(index), after(index)) * span
    const rise = t * t * (3 - 2 * t)

    return start + (end - start) * rise + leave * t * (1 - t) * (1 - t) - arrive * t * t * (1 - t)
  })
}
