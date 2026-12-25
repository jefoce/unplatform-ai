import 'server-only'

import { isNil } from 'lodash-es'

import { RESTORE_DENOISE_MODEL_SIDE_PX, RESTORE_DENOISE_OVERLAP_PX } from '@/core/constants'
import { planTiles } from '@/core/tools/tiling/tile-plan'

import { axisWeights, blendTiles, type WeightedTile } from '../onnx/tiling.mjs'
import type { RgbaImage } from './image'
import { cropPadded, cropRgba } from './restore-buffers.mjs'

export interface DenoiseExecutor {
  runTile: (input: RgbaImage, signal?: AbortSignal) => Promise<RgbaImage>
}

export interface DenoiseImageParams {
  image: RgbaImage
  executor: DenoiseExecutor
  signal?: AbortSignal
}

/**
 * Denoise in 256 px tiles with a 16 px linear overlap.
 * The model always receives its native tile size, so no tile is resized.
 */
export async function denoiseImage(params: DenoiseImageParams): Promise<RgbaImage> {
  const { image, executor, signal } = params

  const plan = planTiles({
    width: image.width,
    height: image.height,
    scale: 1,
    tileSize: RESTORE_DENOISE_MODEL_SIDE_PX,
    overlap: RESTORE_DENOISE_OVERLAP_PX,
  })

  const tiles: WeightedTile[] = []

  for (const tile of plan.tiles) {
    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (isNil(column) || isNil(row)) {
      throw new Error('Tile plan index out of range')
    }

    const output = await executor.runTile(
      cropPadded({
        image,
        rect: tile.source,
        side: RESTORE_DENOISE_MODEL_SIDE_PX,
      }),
      signal,
    )

    const valid = cropRgba({
      image: output,
      rect: { x: 0, y: 0, width: tile.source.width, height: tile.source.height },
    })

    tiles.push({
      buffer: { ...valid, channels: 4 },
      dest: tile.dest,
      weightsX: axisWeights(column, 1),
      weightsY: axisWeights(row, 1),
    })
  }

  const blended = blendTiles({
    width: plan.sourceWidth,
    height: plan.sourceHeight,
    channels: 4,
    tiles,
  })

  return {
    width: blended.width,
    height: blended.height,
    data: new Uint8ClampedArray(blended.data),
  }
}
