import 'server-only'

import { isNil } from 'lodash-es'

import { UPSCALE_TILE_PX } from '@/core/constants'
import {
  axisWeights,
  blendTiles,
  type PixelBuffer,
  type WeightedTile,
} from '@/core/tools/tiling/seam'
import {
  planTiles,
  type TilePlan,
  type TileRect,
  type UpscaleScale,
} from '@/core/tools/tiling/tile-plan'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

export interface RunTileParams {
  scale: UpscaleScale
  signal?: AbortSignal
}

export interface TileExecutor {
  runTile: (input: PixelBuffer, params: RunTileParams) => Promise<PixelBuffer>
  tileSize?: () => Promise<number>
}

/**
 * Fixed model input side when the model declares one, else the shared tile size.
 */
export async function executorTileSize(executor: TileExecutor): Promise<number> {
  if (isNil(executor.tileSize)) {
    return UPSCALE_TILE_PX
  }

  const size = await executor.tileSize()

  if (size <= 0) {
    return UPSCALE_TILE_PX
  }

  return size
}

export interface UpscaleImageParams {
  source: string
  scale: UpscaleScale
  executor: TileExecutor
  plan: TilePlan | null
  tileSize?: number
  format?: 'auto' | 'png'
  signal?: AbortSignal
}

export interface UpscaleImageResult {
  data: Buffer
  format: 'png' | 'jpeg'
  width: number
  height: number
  hasAlpha: boolean
}

interface DecodedImage {
  buffer: PixelBuffer
  hasAlpha: boolean
}

interface TileOutputCheck {
  output: PixelBuffer
  width: number
  height: number
  channels: 3 | 4
}

function channelsOf(count: number): 3 | 4 {
  if (count === 3) {
    return 3
  }

  if (count === 4) {
    return 4
  }

  throw new Error(`Unsupported channel count ${String(count)}`)
}

async function decodeImage(source: string): Promise<DecodedImage> {
  return sharpQueue.run(async () => {
    const metadata = await sharp(source, SHARP_INPUT_OPTIONS).metadata()
    const hasAlpha = metadata.hasAlpha ?? false
    let pipeline = sharp(source, SHARP_INPUT_OPTIONS).rotate()

    if (hasAlpha) {
      pipeline = pipeline.ensureAlpha()
    } else {
      pipeline = pipeline.removeAlpha()
    }

    const decoded = await pipeline.raw().toBuffer({ resolveWithObject: true })
    const channels = channelsOf(decoded.info.channels)

    return {
      buffer: {
        width: decoded.info.width,
        height: decoded.info.height,
        channels,
        data: new Uint8ClampedArray(decoded.data),
      },
      hasAlpha,
    }
  })
}

/**
 * Scales RGB by alpha so hidden transparent pixels cannot bleed into edges.
 * The tiles and the blend then work in premultiplied space.
 */
function premultiplyAlpha(buffer: PixelBuffer): void {
  const { data, channels } = buffer

  if (channels !== 4) {
    return
  }

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 0

    data[index] = Math.round(((data[index] ?? 0) * alpha) / 255)
    data[index + 1] = Math.round(((data[index + 1] ?? 0) * alpha) / 255)
    data[index + 2] = Math.round(((data[index + 2] ?? 0) * alpha) / 255)
  }
}

function unpremultiplyAlpha(buffer: PixelBuffer): void {
  const { data, channels } = buffer

  if (channels !== 4) {
    return
  }

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 0

    if (alpha === 0) {
      data[index] = 0
      data[index + 1] = 0
      data[index + 2] = 0

      continue
    }

    data[index] = Math.min(255, Math.round(((data[index] ?? 0) * 255) / alpha))
    data[index + 1] = Math.min(255, Math.round(((data[index + 1] ?? 0) * 255) / alpha))
    data[index + 2] = Math.min(255, Math.round(((data[index + 2] ?? 0) * 255) / alpha))
  }
}

function cropBuffer(source: PixelBuffer, rect: TileRect): PixelBuffer {
  const { channels } = source
  const data = new Uint8ClampedArray(rect.width * rect.height * channels)
  const rowBytes = rect.width * channels

  for (let y = 0; y < rect.height; y += 1) {
    const from = ((rect.y + y) * source.width + rect.x) * channels

    data.set(source.data.subarray(from, from + rowBytes), y * rowBytes)
  }

  return { width: rect.width, height: rect.height, channels, data }
}

function assertTileOutput(params: TileOutputCheck): void {
  const { output, width, height, channels } = params

  if (output.width !== width || output.height !== height || output.channels !== channels) {
    throw new Error('Executor returned a tile of the wrong size')
  }
}

interface EncodeImageParams {
  buffer: PixelBuffer
  hasAlpha: boolean
  format: 'auto' | 'png'
}

interface EncodedImage {
  data: Buffer
  format: 'png' | 'jpeg'
}

async function encodeImage(params: EncodeImageParams): Promise<EncodedImage> {
  const { buffer, hasAlpha, format } = params

  const image = sharp(Buffer.from(buffer.data), {
    raw: { width: buffer.width, height: buffer.height, channels: buffer.channels },
  })

  return sharpQueue.run(async () => {
    if (format === 'png' || hasAlpha) {
      return { data: await image.png().toBuffer(), format: 'png' }
    }

    return { data: await image.jpeg({ quality: 95, mozjpeg: true }).toBuffer(), format: 'jpeg' }
  })
}

export async function upscaleImage(params: UpscaleImageParams): Promise<UpscaleImageResult> {
  const { source, scale, executor, tileSize, format = 'auto', signal } = params
  const decoded = await decodeImage(source)
  const { buffer, hasAlpha } = decoded

  if (hasAlpha) {
    premultiplyAlpha(buffer)
  }

  const plan =
    params.plan ?? planTiles({ width: buffer.width, height: buffer.height, scale, tileSize })

  const weighted: WeightedTile[] = []

  for (const tile of plan.tiles) {
    signal?.throwIfAborted()

    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (isNil(column) || isNil(row)) {
      throw new Error('Tile plan index out of range')
    }

    const input = cropBuffer(buffer, tile.source)
    const output = await executor.runTile(input, { scale, signal })

    assertTileOutput({
      output,
      width: tile.dest.width,
      height: tile.dest.height,
      channels: buffer.channels,
    })

    weighted.push({
      buffer: output,
      dest: tile.dest,
      weightsX: axisWeights(column, scale),
      weightsY: axisWeights(row, scale),
    })
  }

  const blended = blendTiles({
    width: plan.sourceWidth * scale,
    height: plan.sourceHeight * scale,
    channels: buffer.channels,
    tiles: weighted,
  })

  if (hasAlpha) {
    unpremultiplyAlpha(blended)
  }

  const encoded = await encodeImage({ buffer: blended, hasAlpha, format })

  return { ...encoded, width: blended.width, height: blended.height, hasAlpha }
}
