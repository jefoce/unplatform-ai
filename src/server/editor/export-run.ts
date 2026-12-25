import 'server-only'

import { spawn } from 'node:child_process'

import { isNil } from 'lodash-es'

import { assertFfmpeg, FfmpegError, trackFfmpeg } from '../media/ffmpeg'
import { ffmpegThreadedArgs } from '../media/ffmpeg-threads'
import { niceSpawnPlan } from '../tools/onnx/process-priority'

interface RunExportParams {
  args: string[]
  durationSec: number
  signal: AbortSignal
  onProgress: (percent: number) => void
}

const STDERR_TAIL = 2000

function percentOf(text: string, durationSec: number): number | null {
  const match = [...text.matchAll(/out_time_us=(\d+)/g)].at(-1)

  if (!match) {
    return null
  }

  return Math.min(99, (Number(match[1]) / 1_000_000 / durationSec) * 100)
}

/** Runs one export and reports progress from the ffmpeg progress stream. */
export function runExport(params: RunExportParams): Promise<void> {
  const { args, durationSec, signal, onProgress } = params
  const bin = assertFfmpeg()

  const base = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1']

  const plan = niceSpawnPlan({
    command: /*turbopackIgnore: true*/ bin.path,
    args: [...base, ...ffmpegThreadedArgs(args)],
  })

  return new Promise((resolve, reject) => {
    const child = spawn(/*turbopackIgnore: true*/ plan.command, plan.args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      signal,
      killSignal: 'SIGKILL',
    })

    let errors = ''

    trackFfmpeg(child)

    child.stdout.on('data', (chunk: Buffer) => {
      const percent = percentOf(chunk.toString(), durationSec)

      if (!isNil(percent)) {
        onProgress(percent)
      }
    })

    child.stderr.on('data', (chunk: Buffer) => {
      errors = `${errors}${chunk.toString()}`.slice(-STDERR_TAIL)
    })

    child.on('error', reject)

    child.on('close', (code) => {
      if (code === 0) {
        resolve()

        return
      }

      reject(new FfmpegError(`Export failed: ${errors.trim()}`))
    })
  })
}
