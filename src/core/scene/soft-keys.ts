import { SOFT_NAMES, type SoftName } from './face-warps'
import { curveAt } from './key-track'
import type { FaceWeights } from './scene-preset'

interface SoftKey {
  at: number
  weights: FaceWeights
}

/** A stretch happens in a snap, not in a slow blend. */
const SNAP_SECONDS = 0.2

export type NumberKey = [at: number, values: number[]]

export function softKeys(keys: readonly SoftKey[], clip: SoftClip): NumberKey[] {
  const { name, clipSeconds } = clip

  return keys.flatMap((key, index): NumberKey[] => {
    const previous = keys[index - 1]
    const seconds = key.at * clipSeconds
    const own: NumberKey = [seconds, [key.weights[name] ?? 0]]

    if (!previous || seconds - previous.at * clipSeconds <= SNAP_SECONDS) {
      return [own]
    }

    return [[seconds - SNAP_SECONDS, [previous.weights[name] ?? 0]], own]
  })
}

interface SoftClip {
  name: SoftName
  clipSeconds: number
}

/** Stretch effects from the keys alone. Editing works on this. */
export function keyedSoft(keys: readonly SoftKey[], times: SoftTimes): FaceWeights {
  const face: FaceWeights = {}

  for (const name of SOFT_NAMES) {
    if (isUsed(keys, name)) {
      const track = softKeys(keys, { name, clipSeconds: times.clipSeconds })

      face[name] = curveAt({ keys: track, at: times.at * times.clipSeconds })[0] ?? 0
    }
  }

  return face
}

interface SoftTimes {
  at: number
  clipSeconds: number
}

export function isUsed(keys: readonly SoftKey[], name: SoftName): boolean {
  return keys.some((key) => {
    return (key.weights[name] ?? 0) !== 0
  })
}
