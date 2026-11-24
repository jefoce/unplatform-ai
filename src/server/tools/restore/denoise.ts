import { isNil } from 'lodash-es'

import { UPSCALE_TILE_OVERLAP_PX, UPSCALE_TILE_PX } from '@/core/constants'
import { axisWeights, blendTiles, type WeightedTile } from '@/core/tools/tiling/seam'
import type { TileRect, TileSpan } from '@/core/tools/tiling/tile-plan'

import type { RgbaImage } from './image'

export interface DenoiseExecutor {
  runTile: (input: RgbaImage) => Promise<RgbaImage>
}

export interface DenoiseImageParams {
  image: RgbaImage
  executor: DenoiseExecutor
}

interface DenoiseSpanParams {
  start: number
  length: number
  before: number
  after: number
}

function axisSpans(length: number): TileSpan[] {
  const stride = UPSCALE_TILE_PX - UPSCALE_TILE_OVERLAP_PX
  const spans: TileSpan[] = []

  for (let start = 0; ; start += stride) {
    const previous = spans.at(-1)

    const span: DenoiseSpanParams = {
      start,
      length: Math.min(UPSCALE_TILE_PX, length - start),
      before: 0,
      after: 0,
    }

    if (!isNil(previous)) {
      const overlap = Math.max(0, previous.start + previous.length - start)

      previous.after = overlap
      span.before = overlap
    }

    spans.push(span)

    if (start + UPSCALE_TILE_PX >= length) {
      break
    }
  }

  return spans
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
 * Denoise in 512 tiles with a 32 px linear overlap and keep the source size.
 * NAFNet SIDD trains at width 32, so the tile matches its native field.
 */
export async function denoiseImage(params: DenoiseImageParams): Promise<RgbaImage> {
  const { image, executor } = params
  const columns = axisSpans(image.width)
  const rows = axisSpans(image.height)
  const tiles: WeightedTile[] = []

  for (const spanY of rows) {
    for (const spanX of columns) {
      const rect: TileRect = {
        x: spanX.start,
        y: spanY.start,
        width: spanX.length,
        height: spanY.length,
      }

      const output = await executor.runTile(cropRgba({ image, rect }))

      tiles.push({
        buffer: { ...output, channels: 4 },
        dest: rect,
        weightsX: axisWeights(spanX, 1),
        weightsY: axisWeights(spanY, 1),
      })
    }
  }

  const blended = blendTiles({
    width: image.width,
    height: image.height,
    channels: 4,
    tiles,
  })

  return {
    width: blended.width,
    height: blended.height,
    data: new Uint8ClampedArray(blended.data),
  }
}
