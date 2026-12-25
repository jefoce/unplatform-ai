import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { messageOf } from '@/core/errors'

import type { EngineWorker } from '../onnx/engine-process'
import { engineEntry, exitError, spawnEngine } from '../onnx/engine-spawn'

const ReplySchema = z.object({ id: z.number(), error: z.string().optional() }).loose()

type EngineReply = z.infer<typeof ReplySchema>

interface PendingReply {
  resolve: (reply: EngineReply) => void
  reject: (error: Error) => void
}

/**
 * One Grade child. Requests answer in order, and an abort kills the child at once.
 */
export interface GradeClient {
  request: (message: Record<string, unknown>) => Promise<EngineReply>
  close: () => Promise<void>
}

function settle(pending: Map<number, PendingReply>, reply: EngineReply): void {
  const waiting = pending.get(reply.id)

  pending.delete(reply.id)

  if (isNil(reply.error)) {
    waiting?.resolve(reply)

    return
  }

  waiting?.reject(new Error(reply.error))
}

function listen(worker: EngineWorker, pending: Map<number, PendingReply>): void {
  worker.onMessage((message) => {
    const reply = ReplySchema.safeParse(message)

    if (reply.success) {
      settle(pending, reply.data)
    }
  })

  const rejectAll = (error: Error): void => {
    for (const waiting of pending.values()) {
      waiting.reject(error)
    }

    pending.clear()
  }

  worker.onError(rejectAll)

  worker.onExit(() => {
    rejectAll(exitError({ isReady: worker.isReady() }))
  })
}

export async function openGradeClient(signal: AbortSignal): Promise<GradeClient> {
  signal.throwIfAborted()

  const worker = await spawnEngine(engineEntry('grade'))
  const pending = new Map<number, PendingReply>()
  let nextId = 0

  const handleAbort = (): void => {
    void worker.terminate()
  }

  listen(worker, pending)
  signal.addEventListener('abort', handleAbort, { once: true })

  // An abort while the child was starting fired before anything listened.
  if (signal.aborted) {
    await worker.terminate()
    signal.throwIfAborted()
  }

  return {
    request: (message) => {
      nextId += 1
      const id = nextId

      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })

        try {
          worker.postMessage({ ...message, id })
        } catch (error) {
          pending.delete(id)
          reject(new Error(messageOf(error)))
        }
      })
    },
    close: async () => {
      signal.removeEventListener('abort', handleAbort)
      await worker.terminate()
    },
  }
}
