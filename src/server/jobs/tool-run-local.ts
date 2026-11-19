import 'server-only'

import path from 'node:path'
import { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { TOOL_LOCAL_PARALLEL } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { type ToolOutput, ToolOutputSchema, type ToolRecord } from '@/core/schemas/tool-record'

import { loadTool, updateTool } from '../repos/tools'
import { createLimiter } from '../sync/limiter'
import type { ToolOutcome } from './tool-queue'
import { completeSaving } from './tool-reconcile'

const limiter = createLimiter('toolLocal', TOOL_LOCAL_PARALLEL)

// The compiled route moves under .next, so resolve from the server root instead.
const WORKER_FILE = path.join(process.cwd(), 'src', 'server', 'jobs', 'tool-worker.mjs')

const ToolWorkerMessageSchema = z.object({
  ok: z.boolean(),
  outputs: z.array(ToolOutputSchema).optional(),
  error: z.string().optional(),
})

function runWorker(record: ToolRecord, signal: AbortSignal): Promise<ToolOutput[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_FILE, {
      workerData: {
        id: record.id,
        role: record.role,
        inputs: record.inputs,
        source: record.source,
      },
    })

    let isSettled = false

    function settle(): boolean {
      if (isSettled) {
        return false
      }

      isSettled = true
      signal.removeEventListener('abort', handleAbort)

      return true
    }

    function handleAbort(): void {
      void worker.terminate()

      if (settle()) {
        reject(new Error('Tool job was cancelled'))
      }
    }

    signal.addEventListener('abort', handleAbort, { once: true })

    worker.once('message', (raw: unknown) => {
      const parsed = ToolWorkerMessageSchema.safeParse(raw)

      if (!settle()) {
        return
      }

      if (!parsed.success) {
        reject(new Error('The tool worker sent an invalid message'))

        return
      }

      if (!parsed.data.ok) {
        reject(new Error(parsed.data.error ?? 'The tool worker failed'))

        return
      }

      resolve(parsed.data.outputs ?? [])
    })

    worker.once('error', (error) => {
      if (settle()) {
        reject(error)
      }
    })

    worker.once('exit', (code) => {
      if (settle()) {
        reject(new Error(`The tool worker exited with code ${code}`))
      }
    })
  })
}

async function markCancelled(id: string): Promise<void> {
  await updateTool(id, (record) => {
    if (record.status === 'cancelled') {
      return null
    }

    return { ...record, status: 'cancelled', progress: undefined }
  })
}

/**
 * Runs one built-in tool job at a time in a worker thread.
 */
export function runLocalTool(id: string, signal: AbortSignal): Promise<ToolOutcome> {
  return limiter.run(async (): Promise<ToolOutcome> => {
    const record = await loadTool(id)

    if (isNil(record) || record.engine !== 'builtin') {
      return 'done'
    }

    if (record.status === 'saving') {
      await completeSaving(id)

      return 'done'
    }

    const running = await updateTool(id, (current) => {
      return {
        ...current,
        status: 'running',
        progress: 0,
        error: undefined,
        outputs: [],
      }
    })

    if (isNil(running)) {
      return 'done'
    }

    try {
      const outputs = await runWorker(running, signal)

      if (signal.aborted) {
        await markCancelled(id)

        return 'done'
      }

      const saving = await updateTool(id, (current) => {
        return { ...current, status: 'saving', progress: 100, outputs }
      })

      if (!isNil(saving)) {
        await completeSaving(id)
      }
    } catch (error) {
      if (signal.aborted) {
        await markCancelled(id)

        return 'done'
      }

      await updateTool(id, (current) => {
        return { ...current, status: 'failed', error: messageOf(error, 'Tool failed') }
      })
    }

    return 'done'
  })
}
