import 'server-only'

import { isNil } from 'lodash-es'

import { MAX_IMAGE_PIXELS, UPSCALE_TILE_OVERLAP_PX, UPSCALE_TILE_PX } from '@/core/constants'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
import { planTiles, type TilePlan, type UpscaleScale } from '@/core/tools/tiling/tile-plan'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { premultiplyAlpha, unpremultiplyAlpha, upscalePixels } from '../onnx/upscale-pixels.mjs'

export interface RunTileParams {
  scale: UpscaleScale
  signal?: AbortSignal
}

export interface UpscaleJobParams {
  source: string
  scale: UpscaleScale
  plan: TilePlan | null
  tileSize?: number
  overlap?: number
  format?: 'auto' | 'png'
  maxImagePixels: number
  mock?: boolean
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

export interface UpscaleJobReply {
  data: ArrayBuffer
  ext: string
  width: number
  height: number
  hasAlpha: boolean
}

export interface TileExecutor {
  runTile: (input: PixelBuffer, params: RunTileParams) => Promise<PixelBuffer>
  runImageJob?: (params: UpscaleJobParams) => Promise<UpscaleJobReply>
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
  onProgress?: (percent: number) => void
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
    const channels = decoded.info.channels

    if (channels !== 3 && channels !== 4) {
      throw new Error(`Unsupported channel count ${String(channels)}`)
    }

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

/**
 * In-process upscale, kept for the video frame pipeline.
 * The image tool path sends the whole job to the engine child instead.
 */
export async function upscaleImage(params: UpscaleImageParams): Promise<UpscaleImageResult> {
  const { source, scale, executor, tileSize, format = 'auto', signal } = params
  const { buffer, hasAlpha } = await decodeImage(source)

  if (hasAlpha) {
    premultiplyAlpha(buffer)
  }

  const plan =
    params.plan ?? planTiles({ width: buffer.width, height: buffer.height, scale, tileSize })

  const blended = await upscalePixels({
    buffer,
    plan,
    scale,
    signal,
    runTile: (input) => {
      return executor.runTile(input, { scale, signal })
    },
  })

  if (hasAlpha) {
    unpremultiplyAlpha(blended)
  }

  const encoded = await encodeImage({ buffer: blended, hasAlpha, format })

  return { ...encoded, width: blended.width, height: blended.height, hasAlpha }
}

/**
 * Image tool upscale: the child decodes, tiles, runs the model and encodes.
 */
export async function upscaleImageJob(params: UpscaleImageParams): Promise<UpscaleImageResult> {
  const { source, scale, executor, plan, format = 'auto', signal, onProgress } = params
  const tileSize = params.tileSize ?? (await executorTileSize(executor))

  if (isNil(executor.runImageJob)) {
    throw new Error('The upscale executor cannot run image jobs')
  }

  const reply = await executor.runImageJob({
    source,
    scale,
    plan,
    tileSize,
    overlap: UPSCALE_TILE_OVERLAP_PX,
    format,
    maxImagePixels: MAX_IMAGE_PIXELS,
    signal,
    onProgress,
  })

  const resultFormat = reply.ext === 'png' ? 'png' : 'jpeg'

  return {
    data: Buffer.from(reply.data),
    format: resultFormat,
    width: reply.width,
    height: reply.height,
    hasAlpha: reply.hasAlpha,
  }
}
