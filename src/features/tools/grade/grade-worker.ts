'use client'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { type EngineGrade, type PictureStats, PictureStatsSchema } from '@/core/grade/grade'

const ReplySchema = z.object({
  id: z.number(),
  error: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  data: z.instanceof(ArrayBuffer).optional(),
  stats: PictureStatsSchema.optional(),
})

type WorkerReply = z.infer<typeof ReplySchema>

interface PendingReply {
  resolve: (reply: WorkerReply) => void
  reject: (error: Error) => void
}

interface RenderParams {
  name: string
  settings: EngineGrade
  frame: number
}

/**
 * The Grade engine in a browser worker, so a slider never blocks the page.
 */
export interface GradeWorker {
  setPicture: (name: string, picture: ImageData) => void
  render: (params: RenderParams) => Promise<ImageData>
  measure: (picture: ImageData) => Promise<PictureStats>

  /** Color table of a grade, before its strength. */
  table: (settings: EngineGrade) => Promise<Float32Array>
  terminate: () => void
}

const WORKER_ERROR = 'The preview stopped. Close the editor and open it again.'

function pictureOf(reply: WorkerReply): ImageData {
  const { data, width, height } = reply

  if (isNil(data) || isNil(width) || isNil(height)) {
    throw new Error(WORKER_ERROR)
  }

  return new ImageData(new Uint8ClampedArray(data), width, height)
}

interface CreateGradeWorkerParams {
  onReady: () => void
  onFail: (error: Error) => void
}

export function createGradeWorker(params: CreateGradeWorkerParams): GradeWorker {
  const worker = new Worker('/grade/preview-worker.mjs', { type: 'module' })
  const pending = new Map<number, PendingReply>()
  let nextId = 0

  worker.addEventListener('message', (event) => {
    if (event.data === 'ready') {
      params.onReady()

      return
    }

    const reply = ReplySchema.safeParse(event.data)

    if (!reply.success) {
      return
    }

    const waiting = pending.get(reply.data.id)

    pending.delete(reply.data.id)

    if (isNil(reply.data.error)) {
      waiting?.resolve(reply.data)
    } else {
      waiting?.reject(new Error(reply.data.error))
    }
  })

  worker.addEventListener('error', () => {
    for (const waiting of pending.values()) {
      waiting.reject(new Error(WORKER_ERROR))
    }

    pending.clear()
    params.onFail(new Error(WORKER_ERROR))
  })

  const request = (message: Record<string, unknown>, transfer: ArrayBuffer[]) => {
    nextId += 1
    const id = nextId

    return new Promise<WorkerReply>((resolve, reject) => {
      pending.set(id, { resolve, reject })
      worker.postMessage({ ...message, id }, transfer)
    })
  }

  return {
    setPicture: (name, picture) => {
      const { width, height } = picture
      const data = picture.data.slice().buffer

      worker.postMessage({ type: 'set', name, width, height, data }, [data])
    },
    render: async (params) => {
      return pictureOf(await request({ type: 'render', ...params }, []))
    },
    measure: async (picture) => {
      const data = picture.data.slice().buffer
      const { stats } = await request({ type: 'stats', data }, [data])

      if (isNil(stats)) {
        throw new Error(WORKER_ERROR)
      }

      return stats
    },
    table: async (settings) => {
      const { data } = await request({ type: 'table', settings }, [])

      if (isNil(data)) {
        throw new Error(WORKER_ERROR)
      }

      return new Float32Array(data)
    },
    terminate: () => {
      worker.terminate()
      pending.clear()
    },
  }
}
