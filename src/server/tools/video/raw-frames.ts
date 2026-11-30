import 'server-only'

import { spawn } from 'node:child_process'
import { once } from 'node:events'

import { isNil } from 'lodash-es'

import { assertFfmpeg, FfmpegError, trackFfmpeg } from '../../media/ffmpeg'

export interface RawFramesParams {
  sourcePath: string
  width: number
  height: number
  signal: AbortSignal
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

  let pending = Buffer.alloc(0)
  let isClosed = false

  const closed = new Promise<number | null>((resolve) => {
    child.on('close', (code) => {
      isClosed = true
      resolve(code)
    })
  })

  try {
    for await (const chunk of stdout) {
      pending = Buffer.concat([pending, chunk as Buffer])

      while (pending.length >= frameBytes) {
        yield pending.subarray(0, frameBytes)
        pending = pending.subarray(frameBytes)
      }
    }
  } finally {
    if (!isClosed) {
      child.kill('SIGKILL')
    }
  }

  const exitCode = await closed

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
  signal: AbortSignal
}

export interface RawFramesEncoder {
  write(frame: Buffer): Promise<void>
  close(): Promise<void>
  abort(): void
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
  const { outPath, sourcePath, width, height, fps, audioCodec } = params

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
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '18',
    '-preset',
    'medium',
    '-shortest',
  ]

  if (!isNil(audioCodec)) {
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

  return {
    async write(frame: Buffer): Promise<void> {
      if (isClosed) {
        throw new Error('The encoder is closed')
      }

      try {
        if (!stdin.write(frame)) {
          await once(stdin, 'drain')
        }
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
    },
    abort(): void {
      if (isClosed) {
        return
      }

      isClosed = true
      child.kill('SIGKILL')

      void done.catch(() => {
        return null
      })
    },
  }
}
