import { isNil, range } from 'lodash-es'

import type { VolumePoint } from '@/core/editor/types'

import { VolumePointHandle } from './VolumePointHandle'

interface VolumePointsProps {
  points: VolumePoint[]
  yOf: (gain: number) => number
  perFrame: number
  height: number
}

/** Handles of the volume line. A point is known by its place, because its order never changes. */
export function VolumePoints(props: VolumePointsProps) {
  const { points, yOf, perFrame, height } = props

  return range(points.length).map((place) => {
    const point = points[place]

    if (isNil(point)) {
      return null
    }

    return (
      <VolumePointHandle
        key={place}
        index={place}
        left={point.frame * perFrame}
        top={yOf(point.gain)}
        perFrame={perFrame}
        height={height}
      />
    )
  })
}
