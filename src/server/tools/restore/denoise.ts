import 'server-only'

import { isNil } from 'lodash-es'

import { RESTORE_DENOISE_MODEL_SIDE_PX, RESTORE_DENOISE_OVERLAP_PX } from '@/core/constants'
import { axisWeights, blendTiles, type WeightedTile } from '@/core/tools/tiling/seam'
import { planTiles, type TileRect } from '@/core/tools/tiling/tile-plan'

import type { RgbaImage } from './image'

export interface DenoiseExecutor {
  runTile: (input: RgbaImage, signal?: AbortSignal) => Promise<RgbaImage>
}

export interface DenoiseImageParams {
  image: RgbaImage
  executor: DenoiseExecutor
  signal?: AbortSignal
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

interface CropPaddedParams {
  image: RgbaImage
  rect: TileRect
}

/**
 * Crops a fixed side tile, replicating the border pixels where the crop
 * runs past the image. No scaling, so the model sees native pixels.
 */
function cropPadded(params: CropPaddedParams): RgbaImage {
  const { image, rect } = params
  const side = RESTORE_DENOISE_MODEL_SIDE_PX
  const data = new Uint8ClampedArray(side * side * 4)

  for (let y = 0; y < side; y += 1) {
    const sourceY = Math.min(rect.y + y, image.height - 1)

    for (let x = 0; x < side; x += 1) {
      const sourceX = Math.min(rect.x + x, image.width - 1)
      const source = (sourceY * image.width + sourceX) * 4
      const target = (y * side + x) * 4

      data[target] = image.data[source] ?? 0
      data[target + 1] = image.data[source + 1] ?? 0
      data[target + 2] = image.data[source + 2] ?? 0
      data[target + 3] = image.data[source + 3] ?? 255
    }
  }

  return { width: side, height: side, data }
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

    const output = await executor.runTile(cropPadded({ image, rect: tile.source }), signal)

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
