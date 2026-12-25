import { clamp } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import { addVec, crossVec, dotVec, lengthVec, scaleVec, subVec } from './vector'

/** A round bar, such as a limb. It may be thicker at one end. */
export interface Capsule {
  from: Vec3
  to: Vec3

  /** Radius at both ends. */
  sizes: readonly [number, number]
}

/** How one bar goes through another. `depth` is in meters, below 0 there is a gap. */
export interface Overlap {
  depth: number

  /** The way the first bar has to go, of length 1. */
  away: Vec3

  /** Where along each bar, 0 to 1, they are closest. */
  first: number
  second: number
}

function pointOn(bar: Capsule, share: number): Vec3 {
  return addVec(bar.from, scaleVec(subVec(bar.to, bar.from), share))
}

function sizeAt(bar: Capsule, share: number): number {
  return bar.sizes[0] + (bar.sizes[1] - bar.sizes[0]) * share
}

/** Shares of both bars where their middle lines are closest. */
function closest(a: Capsule, b: Capsule): [first: number, second: number] {
  const u = subVec(a.to, a.from)
  const v = subVec(b.to, b.from)
  const w = subVec(a.from, b.from)
  const [uu, uv, vv] = [dotVec(u, u), dotVec(u, v), dotVec(v, v)]
  const [uw, vw] = [dotVec(u, w), dotVec(v, w)]
  const flat = uu * vv - uv * uv
  let first = 0

  // Bars side by side are equally close everywhere, so their middle counts.
  if (flat < 1e-9 * uu * vv) {
    first = clamp((dotVec(u, subVec(pointOn(b, 0.5), a.from)) + uu / 2) / (2 * uu), 0, 1)
  } else {
    first = clamp((uv * vw - vv * uw) / flat, 0, 1)
  }

  const second = clamp((uv * first + vw) / vv, 0, 1)

  return [clamp((uv * second - uw) / uu, 0, 1), second]
}

export function overlapOf(a: Capsule, b: Capsule): Overlap {
  const [first, second] = closest(a, b)
  const way = subVec(pointOn(a, first), pointOn(b, second))
  const distance = lengthVec(way)
  let away = scaleVec(way, 1 / Math.max(distance, 1e-9))

  // Lines that cross have no way out of their own.
  if (distance < 1e-5) {
    const across = crossVec(subVec(a.to, a.from), subVec(b.to, b.from))

    away = scaleVec(across, 1 / Math.max(lengthVec(across), 1e-9))
  }

  return { first, second, away, depth: sizeAt(a, first) + sizeAt(b, second) - distance }
}
