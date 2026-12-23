import 'server-only'

import { clamp } from 'lodash-es'

export interface BlendAxis {
  lower: Int32Array
  upper: Int32Array
  mix: Float32Array
}

interface BlendAxisParams {
  span: number
  tiles: number
  tilePx: number
}

export function blendAxis(params: BlendAxisParams): BlendAxis {
  const { span, tiles, tilePx } = params
  const lower = new Int32Array(span)
  const upper = new Int32Array(span)
  const mix = new Float32Array(span)

  for (let index = 0; index < span; index += 1) {
    const grid = clamp((index + 0.5) / tilePx - 0.5, 0, tiles - 1)
    const low = Math.floor(grid)

    lower[index] = low
    upper[index] = Math.min(low + 1, tiles - 1)
    mix[index] = grid - low
  }

  return { lower, upper, mix }
}
