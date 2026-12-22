import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

import { isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS, MAX_IMAGE_PIXELS } from '@/core/constants'

import { UploadError } from '../errors'
import { STORAGE_TMP_DIR } from '../paths'
import { runFfmpeg } from './ffmpeg'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from './sharp'

const HEIC_READ_FAILED = "This HEIC photo can't be read"

export interface ConvertedHeic {
  bytes: Buffer
  width: number
  height: number
}

function pngChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8)

  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'latin1')

  const body = Buffer.concat([head, data])
  const crc = Buffer.alloc(4)

  crc.writeUInt32BE(crc32(body) >>> 0, 0)

  return Buffer.concat([body, crc])
}

function pngWithIcc(png: Buffer, icc: Buffer): Buffer {
  if (png.length < 33 || png.toString('latin1', 12, 16) !== 'IHDR') {
    return png
  }

  const ihdrLength = png.readUInt32BE(8)
  const ihdrEnd = 8 + 12 + ihdrLength
  const name = Buffer.from('ICC Profile\0', 'latin1')
  const data = Buffer.concat([name, Buffer.from([0]), deflateSync(icc)])
  const chunk = pngChunk('iCCP', data)

  return Buffer.concat([png.subarray(0, ihdrEnd), chunk, png.subarray(ihdrEnd)])
}

interface ReadHeaderParams {
  source: string
}

async function readHeader(params: ReadHeaderParams) {
  const { source } = params

  const meta = await sharpQueue
    .run(() => {
      return sharp(source, { limitInputPixels: false }).metadata()
    })
    .catch(() => {
      return null
    })

  if (isNil(meta) || isNil(meta.width) || isNil(meta.height)) {
    throw new UploadError(400, HEIC_READ_FAILED)
  }

  if (meta.width * meta.height > MAX_IMAGE_PIXELS) {
    throw new UploadError(400, `Image is too large (max ${MAX_IMAGE_PIXELS} pixels)`)
  }

  return meta
}

interface DecodeParams {
  source: string
  width: number
  height: number
  icc: Buffer | undefined
}

async function decodeToJpeg(params: DecodeParams): Promise<Buffer> {
  const { source, width, height, icc } = params
  const temp = path.join(STORAGE_TMP_DIR, `heic-${randomUUID()}.png`)

  await fs.mkdir(STORAGE_TMP_DIR, { recursive: true, mode: 0o700 })

  try {
    await runFfmpeg({
      args: ['-i', source, '-frames:v', '1', '-y', temp],
      timeoutMs: FFMPEG_TIMEOUTS.frame,
    })

    let png: Buffer = await fs.readFile(temp)

    if (!isNil(icc) && icc.length > 0) {
      png = pngWithIcc(png, icc)
    }

    const pngMeta = await sharpQueue.run(() => {
      return sharp(png, SHARP_INPUT_OPTIONS).metadata()
    })

    if (pngMeta.width !== width || pngMeta.height !== height) {
      throw new UploadError(400, HEIC_READ_FAILED)
    }

    const { data } = await sharpQueue.run(() => {
      return sharp(png, SHARP_INPUT_OPTIONS)
        .rotate()
        .toColorspace('srgb')
        .withIccProfile('srgb')
        .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
        .toBuffer({ resolveWithObject: true })
    })

    return data
  } finally {
    await fs.unlink(temp).catch(() => {})
  }
}

/**
 * Converts one HEIC or HEIF photo to sRGB JPEG bytes.
 * Fails when ffmpeg returns a size different from the header, catching a one-tile decode.
 */
export async function convertHeicToJpeg(source: string): Promise<ConvertedHeic> {
  const meta = await readHeader({ source })
  const width = meta.width ?? 0
  const height = meta.height ?? 0

  let bytes: Buffer

  try {
    bytes = await decodeToJpeg({ source, width, height, icc: meta.icc })
  } catch (error) {
    if (error instanceof UploadError) {
      throw error
    }

    throw new UploadError(400, HEIC_READ_FAILED)
  }

  return { bytes, width, height }
}
