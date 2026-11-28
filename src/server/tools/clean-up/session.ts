import 'server-only'

import { engineEntry, type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import type { CleanUpExecutor } from './engine'

export type CleanUpModelKind = 'migan' | 'lama'

export interface CleanUpExecutorParams {
  modelPath: string
  kind: CleanUpModelKind
  spawn?: () => EngineWorker
}

function spawnSessionWorker(): EngineWorker {
  return spawnEngine(engineEntry('clean-up'))
}

/**
 * One warm worker per model, shared by every clean up call.
 */
export function createCleanUpExecutor(params: CleanUpExecutorParams): CleanUpExecutor {
  const { modelPath, kind, spawn } = params

  const modelId = modelPool.register<InferClient>({
    tool: 'clean-up',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createInferClient({ spawn: workerSpawn, tool: 'clean-up', modelPath })
    },
  })

  return {
    async run({ image, mask }, signal) {
      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run(
          {
            kind,
            width: image.width,
            height: image.height,
            data: new Uint8Array(image.data),
            mask,
          },
          signal,
        )

        if (output.dtype !== 'u8' || output.channels !== 3) {
          throw new Error('The clean up worker returned an unexpected image')
        }

        return {
          width: output.width,
          height: output.height,
          channels: 3,
          data: new Uint8ClampedArray(output.data),
        }
      })
    },
  }
}
