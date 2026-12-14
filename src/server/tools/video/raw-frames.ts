import 'server-only'

import { spawn } from 'node:child_process'

import { isNil } from 'lodash-es'

import { VIDEO_FRAME_WINDOW } from '@/core/constants'
import type { PixelSize } from '@/core/media/geometry'

import { assertFfmpeg, FfmpegError, trackFfmpeg } from '../../media/ffmpeg'

export interface RawFramesParams {
  sourcePath: string
  width: number
  height: number
  signal: AbortSignal
}

interface FillFrameParams {
  chunks: Buffer[]
  target: Buffer
  frameBytes: number
}

/**
 * Copies one whole frame from the chunk queue into a reusable buffer.
 * The queue drops consumed chunks, so the decoder stays linear.
 */
function fillFrame(params: FillFrameParams): void {
  const { chunks, target, frameBytes } = params
  let offset = 0

  while (offset < frameBytes) {
    const chunk = chunks[0]

    if (isNil(chunk)) {
      throw new Error('The video pipe ended inside a frame')
    }

    const take = Math.min(frameBytes - offset, chunk.length)

    chunk.copy(target, offset, 0, take)
    offset += take

    if (take === chunk.length) {
      chunks.shift()
    } else {
      chunks[0] = chunk.subarray(take)
    }
  }
}

interface WindowFrameParams {
  window: Buffer[]
  slot: number
}

/**
 * Reads one slot from the reuse window.
 * The slot is always in range, so an empty window means a bug.
 */
function windowFrame(params: WindowFrameParams): Buffer {
  const { window, slot } = params
  const frame = window[slot]

  if (isNil(frame)) {
    throw new Error('The video frame window is empty')
  }

  return frame
}

/**
 * Decodes the source into rgb24 frames of one fixed size.
 * The caller gets whole frames, never partial reads.
 */
export async function* readRawFrames(params: RawFramesParams): AsyncGenerator<Buffer> {
  const { sourcePath, width, height, signal } = params
  const frameBytes = width * height * 3

  const child = spawnRawFfmpeg(
    ['-i', sourcePath, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-fps_mode', 'passthrough', 'pipe:1'],
    signal,
  )

  const stdout = child.stdout
  let stderr = ''

  if (isNil(stdout)) {
    throw new Error('ffmpeg did not open its video pipe')
  }

  child.stderr?.on('data', (chunk: Buffer) => {
    stderr = `${stderr}${chunk.toString()}`.slice(-2000)
  })

  // A spawn failure emits `error`, which would crash the process without a listener.
  child.on('error', (error) => {
    stderr = `${stderr}${error.message}`.slice(-2000)
  })

  const chunks: Buffer[] = []

  const window = Array.from({ length: VIDEO_FRAME_WINDOW }, () => {
    return Buffer.allocUnsafe(frameBytes)
  })

  let slot = 0
  let buffered = 0
  let isClosed = false

  const closed = new Promise<number | null>((resolve) => {
    child.on('close', (code) => {
      isClosed = true
      resolve(code)
    })
  })

  let exitCode: number | null = null

  try {
    for await (const chunk of stdout) {
      chunks.push(chunk as Buffer)
      buffered += (chunk as Buffer).length

      while (buffered >= frameBytes) {
        const target = windowFrame({ window, slot })

        slot = (slot + 1) % window.length
        fillFrame({ chunks, target, frameBytes })
        buffered -= frameBytes

        yield target
      }
    }
  } finally {
    if (!isClosed) {
      child.kill('SIGKILL')
    }

    stdout.destroy()
    chunks.length = 0
    window.length = 0

    // A consumer that stops early still waits for the decoder to release its handle.
    exitCode = await closed
  }

  if (!signal.aborted && !isNil(exitCode) && exitCode !== 0) {
    throw new FfmpegError(`ffmpeg decode failed: ${stderr}`)
  }
}

export interface RawEncoderParams {
  outPath: string
  sourcePath: string
  width: number
  height: number
  fps: number
  audioCodec: string | null
  shouldKeepAudio?: boolean
  scaleTo?: PixelSize
  signal: AbortSignal
}

export interface RawFramesEncoder {
  write(frame: Buffer): Promise<void>
  close(): Promise<void>
  abort(): Promise<void>
}

function spawnRawFfmpeg(args: string[], signal: AbortSignal) {
  const bin = assertFfmpeg()

  if (!bin.exists) {
    throw new Error('ffmpeg binary not found')
  }

  const child = spawn(bin.path, ['-hide_banner', '-loglevel', 'error', ...args], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  trackFfmpeg(child)

  const kill = () => {
    child.kill('SIGKILL')
  }

  if (signal.aborted) {
    kill()
  } else {
    signal.addEventListener('abort', kill, { once: true })

    child.on('exit', () => {
      signal.removeEventListener('abort', kill)
    })
  }

  return child
}

function encoderArgs(params: RawEncoderParams): string[] {
  const { outPath, sourcePath, width, height, fps, audioCodec, scaleTo } = params
  const { shouldKeepAudio = true } = params

  const args = [
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-s',
    `${String(width)}x${String(height)}`,
    '-r',
    String(fps),
    '-i',
    'pipe:0',
    '-i',
    sourcePath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0?',
  ]

  if (!isNil(scaleTo)) {
    args.push('-vf', `scale=${String(scaleTo.width)}:${String(scaleTo.height)}`)
  }

  args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium')

  if (!shouldKeepAudio) {
    args.push('-an')
  } else if (!isNil(audioCodec)) {
    args.push('-c:a', 'copy')
  }

  args.push('-y', outPath)

  return args
}

/**
 * Encodes rgb24 frames written to stdin and copies the source audio.
 */
export function openRawEncoder(params: RawEncoderParams): RawFramesEncoder {
  const { signal } = params
  const args = encoderArgs(params)

  const child = spawnRawFfmpeg(args, signal)
  const stdin = child.stdin
  let stderr = ''

  if (isNil(stdin)) {
    throw new Error('ffmpeg did not open its encoder pipe')
  }

  child.stderr?.on('data', (chunk: Buffer) => {
    stderr = `${stderr}${chunk.toString()}`.slice(-2000)
  })

  stdin.on('error', (error) => {
    stderr = `${stderr}${error.message}`.slice(-2000)
  })

  const done = new Promise<void>((resolve, reject) => {
    child.on('error', reject)

    child.on('close', (code) => {
      if (code === 0) {
        resolve()

        return
      }

      reject(new FfmpegError(`ffmpeg encode failed: ${stderr}`))
    })
  })

  // close() and abort() settle it, but the child can fail while frames still stream.
  void done.catch(() => {
    return null
  })

  let isClosed = false

  function releasePipes(): void {
    stdin.destroy()
    child.stdout?.destroy()
    child.stderr?.destroy()
  }

  return {
    async write(frame: Buffer): Promise<void> {
      if (isClosed) {
        throw new Error('The encoder is closed')
      }

      try {
        await new Promise<void>((resolve, reject) => {
          stdin.write(frame, (error) => {
            if (isNil(error)) {
              resolve()

              return
            }

            reject(error)
          })
        })
      } catch (error) {
        throw new FfmpegError(`ffmpeg encode failed: ${stderr}`, { cause: error })
      }
    },
    async close(): Promise<void> {
      if (isClosed) {
        return
      }

      isClosed = true
      stdin.end()
      await done

      releasePipes()
    },
    async abort(): Promise<void> {
      if (isClosed) {
        return
      }

      isClosed = true
      child.kill('SIGKILL')
      releasePipes()

      // Wait for the encoder to exit so its handle on the output releases before cleanup.
      await done.catch(() => {
        return null
      })
    },
  }
}
