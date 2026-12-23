import 'server-only'

import { type EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { requestImageJob } from '../onnx/image-job'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import type { CleanUpExecutor, CleanUpImageJobReply, CleanUpJobParams } from './engine'

export type CleanUpModelKind = 'migan' | 'lama'

export interface CleanUpExecutorParams {
  modelPath: string
  kind: CleanUpModelKind
  spawn?: () => EngineWorker | Promise<EngineWorker>
}

function spawnSessionWorker(): Promise<EngineWorker> {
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
    async runImageJob(job: CleanUpJobParams): Promise<CleanUpImageJobReply> {
      return withModel(modelId, async (client: InferClient) => {
        const mask = new Uint8Array(job.mask)

        const reply = await requestImageJob({
          client,
          tool: 'clean-up',
          signal: job.signal,
          message: {
            tool: 'clean-up',
            modelPath,
            kind,
            sourcePath: job.sourceFile,
            mask: mask.buffer,
            maxImagePixels: job.maxImagePixels,
            tunables: job.tunables,
          },
          transfer: [mask.buffer],
        })

        return {
          data: reply.data,
          width: reply.width,
          height: reply.height,
          ext: reply.ext,
          hasAlpha: reply.hasAlpha,
        }
      })
    },
    close() {
      return modelPool.terminate(modelId)
    },
  }
}
