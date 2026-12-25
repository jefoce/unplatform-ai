import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import type { VideoEdit } from '@/core/presets/video/edit'
import type { UploadItem } from '@/core/schemas/upload-item'
import { editClipFps, editClipSize, editShapeReason } from '@/core/video-edit/clip-format'

import { STORAGE_TMP_DIR, uploadPaths } from '../paths'
import { encodeColorArgs } from '../tools/video/color'
import { probeVideo, type VideoInfo } from '../tools/video/frames'
import { runFfmpeg } from './ffmpeg'

const BYTES_PER_MB = 1024 * 1024

/**
 * A converted copy of a clip, sent in place of the upload and deleted after the submit.
 */
export interface EditClipCopy {
  file: string
  ext: string
  mime: string
}

interface ConvertClipParams {
  upload: UploadItem
  edit: VideoEdit
  signal?: AbortSignal
}

interface EncodeParams {
  source: string
  target: string
  info: VideoInfo
  width: number
  height: number
  fps: number
  signal?: AbortSignal
}

async function encodeClip(params: EncodeParams): Promise<void> {
  const { source, target, info, width, height, fps, signal } = params
  let audioArgs = ['-an']

  if (info.hasAudio) {
    audioArgs = ['-c:a', 'aac', '-b:a', '192k']
  }

  const [, scale, ...colorTags] = encodeColorArgs(info.color, { scaleTo: { width, height } })
  const filter = `fps=${String(fps)},${scale}:in_color_matrix=${info.color.matrix}:flags=lanczos`

  await runFfmpeg({
    args: [
      '-i',
      source,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-vf',
      filter,
      ...colorTags,
      '-aspect',
      `${String(width)}:${String(height)}`,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '16',
      '-preset',
      'medium',
      ...audioArgs,
      '-movflags',
      '+faststart',
      '-y',
      target,
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoEncode,
    signal,
  })
}

/**
 * Converts a clip to the size and frame rate the model insists on.
 * Returns null when the clip already fits, so the original bytes are sent.
 */
export async function convertEditClip(params: ConvertClipParams): Promise<EditClipCopy | null> {
  const { upload, edit, signal } = params
  const { format } = edit

  if (isNil(format)) {
    return null
  }

  const source = uploadPaths(upload.id, upload.ext).media
  const info = await probeVideo(source)
  const size = editClipSize(info, format)

  if (isNil(size)) {
    throw new Error(
      editShapeReason(info, format) ?? 'This model does not take a clip of this shape',
    )
  }

  const fps = editClipFps(info.fps, format)

  if (size.width === info.width && size.height === info.height && fps === info.fps) {
    return null
  }

  if (info.isHdr) {
    throw new Error('This model needs a converted copy, and HDR videos cannot be converted yet')
  }

  await fs.mkdir(STORAGE_TMP_DIR, { recursive: true })
  const file = path.join(STORAGE_TMP_DIR, `edit-clip-${randomUUID()}.mp4`)

  try {
    await encodeClip({ source, target: file, info, ...size, fps, signal })
    const stats = await fs.stat(file)

    if (stats.size > edit.clip.maxBytes) {
      const mb = Math.ceil(stats.size / BYTES_PER_MB)

      throw new Error(
        `The converted clip is ${mb} MB, and this model takes up to ${Math.floor(edit.clip.maxBytes / BYTES_PER_MB)} MB`,
      )
    }
  } catch (error) {
    await fs.unlink(file).catch(() => {})

    throw error
  }

  return { file, ext: '.mp4', mime: 'video/mp4' }
}

/**
 * Deletes a converted copy once the provider has it.
 */
export async function removeEditClip(copy: EditClipCopy | null): Promise<void> {
  if (!isNil(copy)) {
    await fs.unlink(copy.file).catch(() => {})
  }
}
