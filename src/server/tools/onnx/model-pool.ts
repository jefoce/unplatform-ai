import 'server-only'

import type { Worker } from 'node:worker_threads'

import type { InferClient } from './infer-client'

/**
 * One loaded ONNX model. The pool keeps at most MODEL_POOL_MAX entries.
 */
export interface ModelPoolEntry {
  worker: Worker
  client: InferClient
  lastUsedAt: number
  estimatedMb: number
  busy: boolean
}

export interface ModelPoolStats {
  loaded: number
  busy: number
  estimatedMb: number
}

export interface ModelPool {
  acquire(modelId: string): Promise<ModelPoolEntry>
  release(modelId: string): void
  stats(): ModelPoolStats
}

export const modelPool: ModelPool = {
  acquire: (_modelId) => {
    throw new Error('TODO: round 7 model pool acquire')
  },
  release: (_modelId) => {
    throw new Error('TODO: round 7 model pool release')
  },
  stats: () => {
    throw new Error('TODO: round 7 model pool stats')
  },
}
