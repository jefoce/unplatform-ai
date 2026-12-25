import 'server-only'

import { FACE_SHAPES } from '@/core/scene/face-shapes'

import type { EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'

const TOOL = 'lip-sync'

function spawnSessionWorker(): Promise<EngineWorker> {
  return spawnEngine(engineEntry(TOOL))
}

interface ReadVoiceParams {
  modelPath: string

  /** Mono float samples at 16 kHz. */
  samples: Uint8Array
  signal?: AbortSignal
}

/** Face shapes of every frame, in the order of `FACE_SHAPES`. */
export async function readVoice(params: ReadVoiceParams): Promise<Float32Array> {
  const { modelPath, samples, signal } = params

  const modelId = modelPool.register<InferClient>({
    tool: TOOL,
    modelPath,
    spawn: spawnSessionWorker,
    createClient: (spawn) => {
      return createInferClient({ spawn, tool: TOOL, modelPath })
    },
  })

  return withModel(modelId, async (client: InferClient) => {
    const output = await client.run(
      { kind: TOOL, width: samples.length / 4, height: 1, data: samples },
      signal,
    )

    if (output.width !== FACE_SHAPES.length) {
      throw new Error('The speech model returned an unknown face')
    }

    return new Float32Array(output.data)
  })
}
