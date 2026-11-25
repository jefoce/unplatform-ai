import 'server-only'

import { isNil } from 'lodash-es'

import { axisWeights, blendTiles, type WeightedTile } from '@/core/tools/tiling/seam'
import { planTiles, type TileRect } from '@/core/tools/tiling/tile-plan'

import type { RgbaImage } from './image'

export interface DenoiseExecutor {
  runTile: (input: RgbaImage) => Promise<RgbaImage>
}

export interface DenoiseImageParams {
  image: RgbaImage
  executor: DenoiseExecutor
}

interface CropRgbaParams {
  image: RgbaImage
  rect: TileRect
}

/**
 * Copy one rectangle out of an RGBA image.
 */
function cropRgba(params: CropRgbaParams): RgbaImage {
  const { image, rect } = params
  const data = new Uint8ClampedArray(rect.width * rect.height * 4)

  for (let y = 0; y < rect.height; y += 1) {
    const sourceStart = ((rect.y + y) * image.width + rect.x) * 4
    const targetStart = y * rect.width * 4

    data.set(image.data.subarray(sourceStart, sourceStart + rect.width * 4), targetStart)
  }

  return { width: rect.width, height: rect.height, data }
}

/**
 * Denoise in 512 px tiles with a 32 px linear overlap.
 * Each tile goes through the executor at the size it was cropped.
 */
export async function denoiseImage(params: DenoiseImageParams): Promise<RgbaImage> {
  const { image, executor } = params
  const plan = planTiles({ width: image.width, height: image.height, scale: 1 })
  const tiles: WeightedTile[] = []

  for (const tile of plan.tiles) {
    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (isNil(column) || isNil(row)) {
      throw new Error('Tile plan index out of range')
    }

    const output = await executor.runTile(cropRgba({ image, rect: tile.source }))

    tiles.push({
      buffer: { ...output, channels: 4 },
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
