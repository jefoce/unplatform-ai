import 'server-only'

import { type ChildProcess, execFile, type ExecFileException } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import type { PixelSize } from '@/core/media/geometry'

import { lowerProcessPriority, niceSpawnPlan } from '../tools/onnx/process-priority'
import { isRunnableFile } from './ffmpeg-binary'
import { ffmpegPath } from './ffmpeg-path'
import { FFMPEG_THREAD_ARGS, ffmpegThreadedArgs } from './ffmpeg-threads'

const MAX_BUFFER = 16 * 1024 * 1024

const running = new Set<ChildProcess>()

/**
 * Raised when ffmpeg exits non-zero.
 * The message carries the stderr tail.
 */
export class FfmpegError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'FfmpegError'
  }
}

/** Tracks one streaming child so quit kills it. */
export function trackFfmpeg(child: ChildProcess): void {
  running.add(child)

  child.on('exit', () => {
    running.delete(child)
  })
}

export interface FfmpegStatus {
  path: string
  exists: boolean
}

export interface MediaProbe {
  durationSec: number | null
  width: number | null
  height: number | null
}

let hasLogged = false

/**
 * Reports the ffmpeg binary once per process.
 */
export function assertFfmpeg(): FfmpegStatus {
  const path = ffmpegPath()
  const hasBinary = isRunnableFile(path)

  if (!hasLogged) {
    hasLogged = true
    console.log('[unplatform-ai] ffmpeg', path, hasBinary)
  }

  return { path, exists: hasBinary }
}

interface ExecFfmpegParams {
  args: string[]
  timeoutMs: number
  signal?: AbortSignal
  hasThreads?: boolean
}

interface ExecFfmpegResult {
  error: ExecFileException | null
  stdout: string
  stderr: string
}

/**
 * Runs one ffmpeg child below normal priority, tracks it for shutdown,
 * and turns a timeout into a clear error.
 */
export function execFfmpeg(params: ExecFfmpegParams): Promise<ExecFfmpegResult> {
  const { args, timeoutMs, signal, hasThreads = false } = params
  const bin = assertFfmpeg()

  if (!bin.exists) {
    return Promise.reject(new Error('ffmpeg binary not found'))
  }

  let execArgs = args

  if (hasThreads) {
    execArgs = [...FFMPEG_THREAD_ARGS, ...args]
  }

  const plan = niceSpawnPlan({
    command: /*turbopackIgnore: true*/ bin.path,
    args: execArgs,
  })

  return new Promise((resolve, reject) => {
    const child = execFile(
      /*turbopackIgnore: true*/ plan.command,
      plan.args,
      {
        maxBuffer: MAX_BUFFER,
        encoding: 'utf8',
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        signal,
      },
      // eslint-disable-next-line @typescript-eslint/max-params -- fixed signature (execFile)
      (error, stdout, stderr) => {
        running.delete(child)

        if (error?.name === 'AbortError') {
          reject(new Error('ffmpeg cancelled'))

          return
        }

        if (error?.killed === true) {
          reject(new Error(`ffmpeg timed out after ${timeoutMs} ms`))

          return
        }

        resolve({ error, stdout, stderr })
      },
    )

    running.add(child)

    if (!plan.isWrapped) {
      lowerProcessPriority({ pid: child.pid, setPriority: os.setPriority, label: 'ffmpeg' })
    }
  })
}

/** Kills every ffmpeg child still running, so quit does not wait on one. */
export function stopAllFfmpeg(): void {
  for (const child of running) {
    child.kill('SIGKILL')
  }

  running.clear()
}

interface RunFfmpegParams {
  args: string[]
  timeoutMs: number
  signal?: AbortSignal
}

export interface SpawnFfmpegParams {
  args: string[]
  signal?: AbortSignal
}

/** Replaces absolute paths in provider stderr with their basename. */
function scrubPaths(text: string): string {
  return text.replaceAll(/(?:[A-Za-z]:[\\/]|\/)[^\s:'"]+/g, (match) => {
    if (match.includes('\\')) {
      return path.win32.basename(match)
    }

    return path.basename(match)
  })
}

export async function runFfmpeg(params: RunFfmpegParams): Promise<void> {
  const { args, timeoutMs, signal } = params

  const { error, stderr } = await execFfmpeg({
    args: ['-nostdin', '-hide_banner', '-loglevel', 'error', ...ffmpegThreadedArgs(args)],
    timeoutMs,
    signal,
  })

  if (error) {
    throw new FfmpegError(`ffmpeg failed: ${scrubPaths(stderr).slice(-2000)}`)
  }
}

interface ExtractFrameParams {
  videoPath: string
  atSec: number
  width: number
  outPath: string
}

export async function extractFrame(params: ExtractFrameParams): Promise<void> {
  const { videoPath, atSec, width, outPath } = params
  const evenWidth = Math.max(2, Math.floor(width / 2) * 2)

  await runFfmpeg({
    args: [
      '-ss',
      String(atSec),
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-vf',
      `scale=${evenWidth}:-2`,
      '-y',
      outPath,
    ],
    timeoutMs: FFMPEG_TIMEOUTS.frame,
  })

  await verifyFrame(outPath)
}

/** Reads duration and dimensions by parsing `ffmpeg -i` stderr. */
export async function probeMedia(filePath: string): Promise<MediaProbe> {
  const stderr = await captureStderr(['-i', filePath])
  const duration = /Duration:\s*(\d+):(\d+):(\d+\.\d+)/.exec(stderr)

  const durationSec = duration
    ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
    : null

  const lines = stderr.split('\n')

  const videoLine = lines.find((line) => {
    return line.includes('Video:')
  })

  let candidates = lines

  if (isNonEmptyString(videoLine)) {
    candidates = [videoLine, ...lines]
  }

  for (const line of candidates) {
    const size = /(\d{2,5})x(\d{2,5})/.exec(line)

    if (!size) {
      continue
    }

    const width = Number(size[1])
    const height = Number(size[2])

    if (width > 0 && height > 0) {
      return { durationSec, width, height }
    }
  }

  return { durationSec, width: null, height: null }
}

export async function verifyFrame(outPath: string): Promise<void> {
  const stats = await fs.stat(outPath).catch(() => {
    return null
  })

  if (!stats || stats.size === 0) {
    throw new Error('Frame extraction failed')
  }
}

interface MakeTestVideoOptions extends PixelSize {
  durationSec: number
}

export async function makeTestVideo(outPath: string, opts: MakeTestVideoOptions): Promise<void> {
  await runFfmpeg({
    args: [
      '-f',
      'lavfi',
      '-i',
      `testsrc2=size=${opts.width}x${opts.height}:rate=24`,
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440',
      '-t',
      String(opts.durationSec),
      '-shortest',
      '-pix_fmt',
      'yuv420p',
      '-y',
      outPath,
    ],
    timeoutMs: FFMPEG_TIMEOUTS.mock,
  })
}

export async function captureStderr(
  args: string[],
  timeoutMs: number = FFMPEG_TIMEOUTS.probe,
): Promise<string> {
  const { error, stderr } = await execFfmpeg({
    args: ['-nostdin', ...args],
    timeoutMs,
    hasThreads: true,
  })

  if (error?.code === 'ENOENT') {
    throw new Error('ffmpeg binary not found')
  }

  // `ffmpeg -i` exits non-zero without an output file, stderr still holds the probe.
  return stderr
}
