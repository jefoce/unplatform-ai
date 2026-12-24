import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES } from '@/core/constants'
import type { ToolRecord, ToolRecordOutput } from '@/core/schemas/tool-record'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { makeTestVideo } from '../media/ffmpeg'
import { BodyTooLargeError } from '../media/read-capped-body'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { STORAGE_TMP_DIR } from '../paths'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { fetchCustomResultBuffer } from '../providers/custom/result'
import { probeVideo } from '../tools/video/frames'

export interface ToolOutputFile {
  file: string
  ext: string
  width: number
  height: number
  hasAlpha: boolean
  durationSec?: number
}

export interface DownloadToolOutputParams {
  record: ToolRecord
  output: ToolRecordOutput
  signal?: AbortSignal
}

const IMAGE_EXTENSIONS = {
  png: '.png',
  jpeg: '.jpg',
  webp: '.webp',
} satisfies Record<string, string>

function extensionOf(url: string, fallback: string): string {
  const ext = path.extname(new URL(url).pathname).toLowerCase()

  if (ext === '') {
    return fallback
  }

  return ext
}

function fallbackExtension(kind: string): string {
  if (kind === 'video') {
    return '.mp4'
  }

  return '.png'
}

interface ImageInfoParams {
  buffer: Buffer
  file: string
}

async function imageInfo(params: ImageInfoParams): Promise<ToolOutputFile> {
  const { buffer, file } = params

  const metadata = await sharpQueue.run(() => {
    return sharp(buffer, SHARP_INPUT_OPTIONS).metadata()
  })

  const format = metadata.format ?? ''
  const ext = IMAGE_EXTENSIONS[format as keyof typeof IMAGE_EXTENSIONS]

  if (isNil(ext) || isNil(metadata.width) || isNil(metadata.height)) {
    throw new Error('Tool result is not a supported image')
  }

  return {
    file,
    ext,
    width: metadata.width,
    height: metadata.height,
    hasAlpha: metadata.hasAlpha ?? false,
  }
}

async function mockResultBuffer(output: ToolRecordOutput): Promise<Buffer> {
  if (output.kind === 'video') {
    const file = path.join(STORAGE_TMP_DIR, `mock-result-${randomUUID()}.mp4`)

    await fs.mkdir(STORAGE_TMP_DIR, { recursive: true })

    try {
      await makeTestVideo(file, { width: 160, height: 120, durationSec: 1 })

      return await fs.readFile(file)
    } finally {
      await fs.unlink(file).catch(() => {
        return null
      })
    }
  }

  return sharp({ create: { width: 160, height: 120, channels: 4, background: '#7a8f8f' } })
    .png()
    .toBuffer()
}

function isMockResult(result: ToolRecordOutput): boolean {
  if (!isCustomEndpointMockMode()) {
    return false
  }

  try {
    return new URL(result.file).hostname === 'mock.invalid'
  } catch {
    return false
  }
}

/**
 * Downloads one URL tool result into the tool temp dir and reads its size.
 */
export async function downloadToolOutput(
  params: DownloadToolOutputParams,
): Promise<ToolOutputFile> {
  const { record, output, signal } = params
  const endpointId = record.binding?.endpointId

  if (isNil(endpointId)) {
    throw new Error('Tool output has no endpoint')
  }

  const endpoint = await getEndpoint(endpointId)

  if (isNil(endpoint)) {
    throw new Error('Tool endpoint is not available')
  }

  const kind = output.kind === 'image' ? 'image' : 'video'
  let buffer: Buffer

  if (isMockResult(output)) {
    buffer = await mockResultBuffer(output)
  } else {
    try {
      buffer = await fetchCustomResultBuffer({
        endpoint,
        url: output.file,
        kind,
        signal,
      })
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        throw new Error('Tool result is larger than the limit')
      }

      throw error
    }
  }

  if (buffer.byteLength > CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES) {
    throw new Error('Tool result is larger than the limit')
  }

  const dir = path.join(STORAGE_TMP_DIR, record.id)
  const name = `${randomUUID()}${extensionOf(output.file, fallbackExtension(output.kind))}`
  const file = path.join(/*turbopackIgnore: true*/ dir, name)

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, buffer, { mode: 0o600 })

  if (output.kind === 'video') {
    const info = await probeVideo(file)

    return {
      file,
      ext: path.extname(file),
      width: info.width,
      height: info.height,
      hasAlpha: info.hasAlpha,
      durationSec: info.durationSec,
    }
  }

  return imageInfo({ buffer, file })
}
