import 'server-only'

import { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { CLEAN_UP_SESSION_IDLE_MS } from '@/core/constants'

import { globalState } from '../../global-state'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import type { CleanUpExecutor } from './engine'

export type CleanUpModelKind = 'migan' | 'lama'

export interface CleanUpExecutorParams {
  modelPath: string
  kind: CleanUpModelKind
  spawn?: () => Worker
}

function spawnSessionWorker(): Worker {
  return new Worker(new URL('./session-worker.mjs', import.meta.url))
}

const clients = globalState<Map<string, InferClient>>('cleanUpSessionClients', () => {
  return new Map()
})

interface ClientParams {
  modelPath: string
  kind: CleanUpModelKind
  spawn?: () => Worker
}

function clientFor(params: ClientParams): InferClient {
  const { modelPath, kind, spawn } = params
  const key = `${kind}:${modelPath}`

  if (!isNil(spawn)) {
    return createInferClient({
      spawn,
      tool: 'clean-up',
      modelPath,
      idleMs: CLEAN_UP_SESSION_IDLE_MS,
    })
  }

  let client = clients.get(key)

  if (isNil(client)) {
    client = createInferClient({
      spawn: spawnSessionWorker,
      tool: 'clean-up',
      modelPath,
      idleMs: CLEAN_UP_SESSION_IDLE_MS,
    })

    clients.set(key, client)
  }

  return client
}

/**
 * One warm worker per model, shared by every clean up call.
 */
export function createCleanUpExecutor(params: CleanUpExecutorParams): CleanUpExecutor {
  const { modelPath, kind } = params
  const client = clientFor({ modelPath, kind, spawn: params.spawn })

  return {
    async run({ image, mask }) {
      const output = await client.run({
        kind,
        width: image.width,
        height: image.height,
        data: new Uint8Array(image.data),
        mask,
      })

      if (output.dtype !== 'u8' || output.channels !== 3) {
        throw new Error('The clean up worker returned an unexpected image')
      }

      return {
        width: output.width,
        height: output.height,
        channels: 3,
        data: new Uint8ClampedArray(output.data),
      }
    },
  }
}
