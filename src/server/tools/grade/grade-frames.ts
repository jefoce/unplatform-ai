import 'server-only'

import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { GRADE_VIDEO_WORKERS } from '@/core/constants'
import type { EngineGrade } from '@/core/grade/grade'
import type { PixelSize } from '@/core/media/geometry'

import { type GradeClient, openGradeClient } from './client'

const FrameReplySchema = z.object({ data: z.instanceof(Uint8Array) })

/**
 * Frames in flight per worker. One is graded while the next one waits, so no worker idles.
 */
const FRAMES_PER_WORKER = 2

interface GradeFramesParams {
  size: PixelSize
  channels: 3 | 4
  settings: EngineGrade
  frames: AsyncIterable<Buffer> | Iterable<Buffer>

  /** Film frame of each picture. Grain, dust and shake depend on it alone. */
  filmFrameOf: (index: number) => number
  write: (frame: Buffer, index: number) => Promise<void>
  signal: AbortSignal
}

interface FrameCounts {
  decoded: number
  encoded: number
}

async function gradeFrame(client: GradeClient, message: Record<string, unknown>): Promise<Buffer> {
  const { data } = FrameReplySchema.parse(await client.request(message))

  return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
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

async function streamFrames(
  clients: readonly GradeClient[],
  params: GradeFramesParams,
): Promise<FrameCounts> {
  const { frames, filmFrameOf, write, signal } = params
  const pending: Promise<Buffer>[] = []
  let decoded = 0
  let encoded = 0

  const writeNext = async (): Promise<void> => {
    const frame = await pending.shift()

    if (!isNil(frame)) {
      await write(frame, encoded)
      encoded += 1
    }
  }

  for await (const data of frames) {
    signal.throwIfAborted()

    const client = clients[decoded % clients.length]

    if (isNil(client)) {
      throw new Error('The Grade engine has no worker')
    }

    const frame = gradeFrame(client, { type: 'frame', frame: filmFrameOf(decoded), data })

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

  return { decoded, encoded }
}

/**
 * Sends frames to the workers in turn and hands them back in order. The Grade tool and the
 * timeline both render through here. The worker count never changes a pixel.
 */
export async function gradeFrames(params: GradeFramesParams): Promise<FrameCounts> {
  const { size, channels, settings, signal } = params
  const clients = await openClients(GRADE_VIDEO_WORKERS, signal)

  try {
    await Promise.all(
      clients.map((client) => {
        return client.request({ type: 'open', ...size, channels, settings })
      }),
    )

    return await streamFrames(clients, params)
  } finally {
    await closeClients(clients)
  }
}
