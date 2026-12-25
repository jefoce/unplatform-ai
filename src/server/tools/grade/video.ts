import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { GRADE_VIDEO_WORKERS } from '@/core/constants'
import type { EngineGrade } from '@/core/grade/grade'
import { etaSecondsOf } from '@/core/progress'
import type { ToolOutput } from '@/core/tools/tool-output'

import { removeTempDir } from '../../fs/temp-dir'
import { setProgress } from '../common'
import { copyRunTempFile, runScratchDirPath } from '../tool-run-outputs'
import {
  assertFrameLimit,
  expectedFrameCount,
  probeVideo,
  videoContainerFor,
  type VideoInfo,
} from '../video/frames'
import { openRawEncoder, type RawFramesEncoder, readRawFrames } from '../video/raw-frames'
import { assertRawFrameCounts } from '../video/raw-matting'
import { type GradeClient, openGradeClient } from './client'
import { assertGradableVideo } from './video-limits'

const FrameReplySchema = z.object({ data: z.instanceof(Uint8Array) })

/**
 * Frames in flight per worker. One is graded while the next one waits, so no worker idles.
 */
const FRAMES_PER_WORKER = 2

interface GradeFramesParams {
  id: string
  sourcePath: string
  meta: VideoInfo
  clients: readonly GradeClient[]
  encoder: RawFramesEncoder
  signal: AbortSignal
}

async function gradeFrame(client: GradeClient, message: Record<string, unknown>): Promise<Buffer> {
  const { data } = FrameReplySchema.parse(await client.request(message))

  return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
}

/**
 * Sends frames to the workers in turn and writes them back in order.
 * Grain depends on the frame number only, so the worker count never changes a pixel.
 */
async function gradeFrames(params: GradeFramesParams): Promise<void> {
  const { id, sourcePath, meta, clients, encoder, signal } = params
  const total = expectedFrameCount(meta)
  const startedAt = Date.now()
  const pending: Promise<Buffer>[] = []
  let decoded = 0
  let encoded = 0

  const writeNext = async (): Promise<void> => {
    const frame = await pending.shift()

    if (isNil(frame)) {
      return
    }

    await encoder.write(frame)
    encoded += 1

    await setProgress({
      id,
      progress: Math.min(99, Math.round((encoded / total) * 100)),
      etaSeconds: etaSecondsOf({ done: encoded, total, elapsedMs: Date.now() - startedAt }),
    })
  }

  for await (const data of readRawFrames({ ...meta, sourcePath, signal })) {
    signal.throwIfAborted()

    const client = clients[decoded % clients.length]

    if (isNil(client)) {
      throw new Error('The Grade engine has no worker')
    }

    const frame = gradeFrame(client, { type: 'frame', frame: decoded, data })

    // A later frame can fail while this loop still waits for an earlier one.
    frame.catch(() => {
      return null
    })

    pending.push(frame)
    decoded += 1

    if (pending.length >= clients.length * FRAMES_PER_WORKER) {
      await writeNext()
    }
  }

  while (!isEmpty(pending)) {
    await writeNext()
  }

  signal.throwIfAborted()
  assertRawFrameCounts({ decoded, encoded, totalFrames: total })
}

async function closeClients(clients: readonly GradeClient[]): Promise<void> {
  await Promise.all(
    clients.map((client) => {
      return client.close()
    }),
  )
}

/**
 * Starts every worker or none. When one fails to start, the others are closed.
 */
async function openClients(count: number, signal: AbortSignal): Promise<GradeClient[]> {
  const starts = await Promise.allSettled(
    Array.from({ length: count }, () => {
      return openGradeClient(signal)
    }),
  )

  const clients = starts.flatMap((start) => {
    if (start.status === 'fulfilled') {
      return [start.value]
    }

    return []
  })

  const failed = starts.find((start) => {
    return start.status === 'rejected'
  })

  if (!isNil(failed)) {
    await closeClients(clients)

    throw failed.reason
  }

  return clients
}

export interface RunGradeVideoParams {
  id: string
  runId: string
  sourcePath: string
  settings: EngineGrade
  signal: AbortSignal
}

/**
 * Grades every frame of a clip and copies its audio.
 */
export async function runGradeVideo(params: RunGradeVideoParams): Promise<ToolOutput> {
  const { id, runId, sourcePath, settings, signal } = params
  const meta = await probeVideo(sourcePath)

  assertGradableVideo(meta)
  assertFrameLimit(expectedFrameCount(meta))

  const { width, height } = meta
  const tempDir = runScratchDirPath(id)
  const outPath = path.join(tempDir, `graded.${videoContainerFor(sourcePath)}`)

  let clients: GradeClient[] = []
  let encoder: RawFramesEncoder | null = null

  try {
    await fs.mkdir(tempDir, { recursive: true })
    clients = await openClients(GRADE_VIDEO_WORKERS, signal)

    await Promise.all(
      clients.map((client) => {
        return client.request({ type: 'open', width, height, settings })
      }),
    )

    encoder = openRawEncoder({ ...meta, outPath, sourcePath, signal })
    await gradeFrames({ id, sourcePath, meta, clients, encoder, signal })
    await encoder.close()

    return {
      file: await copyRunTempFile({ recordId: runId, source: outPath }),
      kind: 'video',
      width,
      height,
      durationSec: meta.durationSec,
      hasAlpha: false,
    }
  } catch (error) {
    await encoder?.abort()

    throw error
  } finally {
    await closeClients(clients)
    await removeTempDir(tempDir)
  }
}
