import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import type { SceneClipQuery } from '@/core/scene/clip'
import type { SceneRenderQuery } from '@/core/schemas/scene-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import { HttpError } from '../errors'
import { removeFile } from '../fs/json-file'
import { execFfmpeg, FfmpegError } from '../media/ffmpeg'
import { STORAGE_TMP_DIR } from '../paths'
import { createStagedUpload } from '../services/upload-staged'
import { probe } from '../uploads/upload-probe'
import { removeFrameFiles, soundFile, writeFrameFiles } from './frame-files'

export interface EncodeSceneClipParams {
  body: ReadableStream<Uint8Array> | null
  query: SceneRenderQuery
  signal: AbortSignal
}

const LEFTOVER = /^scene-[0-9a-f-]{36}(\.mp4)?$/

/** Files of a clip whose encode was cut off by a crash. Clips take turns, so none is in use. */
async function removeLeftovers(): Promise<void> {
  const names = await fs.readdir(STORAGE_TMP_DIR)

  for (const name of names) {
    const place = path.join(STORAGE_TMP_DIR, name)

    if (LEFTOVER.test(name) && name.endsWith('.mp4')) {
      await removeFile(place)
    } else if (LEFTOVER.test(name)) {
      await removeFrameFiles(place)
    }
  }
}

/** Turns a stream of JPEG frames into an MP4 and stores it as a normal upload. */
export async function encodeSceneClip(params: EncodeSceneClipParams): Promise<UploadItem> {
  const { body, query, signal } = params

  if (isNil(body)) {
    throw new HttpError(400, 'No frames provided')
  }

  const base = path.join(STORAGE_TMP_DIR, `scene-${randomUUID()}`)
  const clipPath = `${base}.mp4`

  await removeLeftovers()
  await fs.mkdir(base)

  try {
    await writeFrameFiles({
      body: body as unknown as AsyncIterable<Uint8Array>,
      dir: base,
      frames: query.frames,
      hasSound: query.sound,
      size: query,
      signal,
    })

    const { error, stderr } = await execFfmpeg({
      args: clipArgs({ query, framesDir: base, clipPath }),
      timeoutMs: FFMPEG_TIMEOUTS.videoEncode,
      signal,
    })

    if (!isNil(error) && /decod|invalid data|corrupt/i.test(stderr)) {
      throw new HttpError(400, 'Some frames are missing or broken')
    }

    if (!isNil(error)) {
      throw new FfmpegError(`ffmpeg scene encode failed: ${stderr.slice(-2000)}`)
    }

    await assertClip(clipPath, query)

    return await createStagedUpload({
      temp: clipPath,
      originalName: `${query.title}.mp4`,
      sceneHash: query.hash,
    })
  } finally {
    await Promise.all([removeFrameFiles(base), removeFile(clipPath)])
  }
}

interface ClipArgsParams {
  query: SceneClipQuery
  framesDir: string
  clipPath: string
}

function clipArgs(params: ClipArgsParams): string[] {
  const { query, framesDir, clipPath } = params
  const soundArgs: string[] = []

  if (query.sound) {
    soundArgs.push('-protocol_whitelist', 'file', '-i', soundFile(framesDir))
  }

  return [
    '-hide_banner',
    '-loglevel',
    'error',
    // A broken frame stops the encode instead of dropping out of the clip.
    '-xerror',
    '-err_detect',
    'explode',
    '-protocol_whitelist',
    'file',
    '-f',
    'image2',
    '-framerate',
    String(query.fps),
    '-i',
    // A percent sign in the folder would read as a pattern.
    path.join(framesDir.replaceAll('%', '%%'), '%05d.jpg'),
    ...soundArgs,
    '-frames:v',
    String(query.frames),
    '-vf',
    `scale=${String(query.width)}:${String(query.height)}`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '16',
    '-preset',
    'medium',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-t',
    String(query.frames / query.fps),
    '-y',
    clipPath,
  ]
}

/** A clip shorter than announced means lost frames, so it is refused. */
async function assertClip(clipPath: string, query: SceneClipQuery): Promise<void> {
  const { durationSec } = await probe(clipPath, 'video')
  const expected = query.frames / query.fps

  if (isNil(durationSec) || Math.abs(durationSec - expected) > 0.5 / query.fps) {
    throw new HttpError(400, 'Some frames are missing or broken')
  }
}
