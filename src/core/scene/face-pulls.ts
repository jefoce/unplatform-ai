import { clamp, isNil } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import type { FaceHandle } from './face-handles'
import { PULL_AXES, PULL_METERS, type PullPlace } from './face-warps'
import type { FaceWeights } from './scene-preset'
import { mirrorVec } from './vector'

/** A dot that takes the skin with it. */
export interface PullHandle extends FaceHandle {
  place: PullPlace

  /** The same place on the other half of the face. */
  mirror: PullPlace | undefined
}

type PullRow = [place: PullPlace, title: string, vertex: number, mirror?: PullPlace]

const ROWS: readonly PullRow[] = [
  ['MouthLeft', 'Mouth corner', 6213, 'MouthRight'],
  ['MouthRight', 'Mouth corner', 5708, 'MouthLeft'],
  ['CheekLeft', 'Cheek', 3869, 'CheekRight'],
  ['CheekRight', 'Cheek', 1662, 'CheekLeft'],
  ['Nose', 'Nose', 4841],
  ['Chin', 'Chin', 966],
  ['LipUpper', 'Upper lip', 0],
  ['LipLower', 'Lower lip', 5518],
  ['BrowLeft', 'Brow', 2550, 'BrowRight'],
  ['BrowRight', 'Brow', 309, 'BrowLeft'],
]

export const PULL_HANDLES: readonly PullHandle[] = ROWS.map(([place, title, vertex, mirror]) => {
  return {
    id: `pull-${place}`,
    title: `${title}: pull the skin`,
    vertex,
    side: null,
    height: null,
    mirrorId: null,
    place,
    mirror,
  }
})

interface DragPullParams {
  weights: FaceWeights
  handle: PullHandle

  /** Way of the drag to the person's left, up and front, in meters. */
  by: Vec3
  isMirrored: boolean
}

function pulledBy(weights: FaceWeights, place: PullPlace): (by: Vec3) => FaceWeights {
  return (by) => {
    const next = { ...weights }

    for (const [index, axis] of PULL_AXES.entries()) {
      const name = `pull${place}${axis}` as const
      const value = (weights[name] ?? 0) + (by[index] ?? 0) / PULL_METERS

      next[name] = clamp(value, -1, 1)
    }

    return next
  }
}

/** Face after a pull, counted from the face at the start of the drag. */
export function dragPull(params: DragPullParams): FaceWeights {
  const { weights, handle, by, isMirrored } = params
  const next = pulledBy(weights, handle.place)(by)

  if (!isMirrored || isNil(handle.mirror)) {
    return next
  }

  return pulledBy(next, handle.mirror)(mirrorVec(by))
}
