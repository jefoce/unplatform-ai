import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { SCENE_CLIP_MAX_BYTES, SCENE_FRAME_MAX_BYTES } from '@/core/scene/clip'

import { HttpError } from '../errors'
import sharp, { sharpQueue } from '../media/sharp'

const LENGTH_BYTES = 4

function frameFile(dir: string, index: number): string {
  return path.join(dir, `${String(index).padStart(5, '0')}.jpg`)
}

/** The voices of a clip. ffmpeg only reads numbered pictures as frames, so it can lie beside them. */
export function soundFile(dir: string): string {
  return path.join(dir, 'sound.wav')
}

function isWav(file: Buffer): boolean {
  return file.toString('latin1', 0, 4) === 'RIFF' && file.toString('latin1', 8, 12) === 'WAVE'
}

function isJpeg(frame: Buffer): boolean {
  return frame[0] === 0xff && frame[1] === 0xd8 && frame[2] === 0xff
}

/** Size of the next frame, or null while its bytes are still arriving. */
function nextFrameSize(pending: Buffer): number | null {
  if (pending.length < LENGTH_BYTES) {
    return null
  }

  const size = pending.readUInt32LE(0)

  if (size === 0 || size > SCENE_FRAME_MAX_BYTES) {
    throw new HttpError(400, 'Invalid frame size')
  }

  if (pending.length < LENGTH_BYTES + size) {
    return null
  }

  return size
}

/** Reads the header only, so a small file cannot unpack into a giant picture. */
async function assertFrameSize(frame: Buffer, wanted: PixelSize): Promise<void> {
  const meta = await sharpQueue
    .run(() => {
      return sharp(frame, { limitInputPixels: false }).metadata()
    })
    .catch(() => {
      return null
    })

  if (meta?.width !== wanted.width || meta.height !== wanted.height) {
    throw new HttpError(400, 'A frame has the wrong size')
  }
}

interface WriteFrameParams {
  file: string
  frame: Buffer
  size: PixelSize
}

async function writeFrame(params: WriteFrameParams): Promise<void> {
  const { file, frame, size } = params

  if (!isJpeg(frame)) {
    throw new HttpError(400, 'Invalid frame')
  }

  await assertFrameSize(frame, size)
  await fs.writeFile(file, frame, { flag: 'wx' })
}

async function writeSound(dir: string, sound: Buffer): Promise<void> {
  if (!isWav(sound)) {
    throw new HttpError(400, 'Invalid sound')
  }

  await fs.writeFile(soundFile(dir), sound, { flag: 'wx' })
}

interface WritePartParams {
  dir: string
  part: Buffer
  count: number
  frames: number
  size: PixelSize
}

/** Frames come first, then the sound. */
async function writePart(params: WritePartParams): Promise<void> {
  const { dir, part, count, frames, size } = params

  if (count === frames) {
    await writeSound(dir, part)

    return
  }

  await writeFrame({ file: frameFile(dir, count), frame: part, size })
}

interface WriteFramesParams {
  body: AsyncIterable<Uint8Array>
  dir: string
  frames: number

  /** One WAV file follows the last frame. */
  hasSound: boolean
  size: PixelSize
  signal: AbortSignal
}

/**
 * Splits the body into numbered JPEG files. Each frame follows its length as
 * four little-endian bytes. The bundled ffmpeg reads numbered files, not pipes.
 */
export async function writeFrameFiles(params: WriteFramesParams): Promise<void> {
  const { body, dir, frames, hasSound, size: wanted, signal } = params
  const parts = hasSound ? frames + 1 : frames
  let pending = Buffer.alloc(0)
  let total = 0
  let count = 0

  for await (const chunk of body) {
    signal.throwIfAborted()
    total += chunk.length

    if (total > SCENE_CLIP_MAX_BYTES) {
      throw new HttpError(413, 'Clip is too large')
    }

    pending = Buffer.concat([pending, chunk])

    for (let size = nextFrameSize(pending); !isNil(size); size = nextFrameSize(pending)) {
      const frame = pending.subarray(LENGTH_BYTES, LENGTH_BYTES + size)

      if (count >= parts) {
        throw new HttpError(400, 'Invalid frame')
      }

      await writePart({ dir, part: frame, count, frames, size: wanted })

      count += 1
      pending = pending.subarray(LENGTH_BYTES + size)
    }
  }

  if (count !== parts || pending.length > 0) {
    throw new HttpError(400, 'Some frames are missing')
  }
}

/** Removes the frame files one by one, then the empty folder. */
export async function removeFrameFiles(dir: string): Promise<void> {
  const names = await fs.readdir(dir)

  await Promise.all(
    names.map((name) => {
      return fs.unlink(path.join(dir, name))
    }),
  )

  await fs.rmdir(dir)
}
