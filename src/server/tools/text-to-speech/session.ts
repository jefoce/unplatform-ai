import 'server-only'

import type { EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { InferResultSchema } from '../onnx/infer-protocol'
import { modelPool, withModel } from '../onnx/model-pool'
import type { VoiceStyle } from './voice-files'

const TOOL = 'text-to-speech'

/** More steps sound a little cleaner. With 8 the words were read back right in every test. */
const STEPS = 8

/** The pace its makers use. */
const SPEED = 1.05

function spawnSessionWorker(): Promise<EngineWorker> {
  return spawnEngine(engineEntry(TOOL))
}

/** Numbers from the settings file of the model. */
export interface VoiceSettings {
  sampleRate: number
  latentSamples: number
  latentRows: number
}

/** The models are duration, text encoder, estimator and vocoder, in this order. */
interface SpeakLineParams {
  models: readonly [string, string, string, string]
  textIds: readonly number[]
  style: VoiceStyle
  settings: VoiceSettings
  signal?: AbortSignal
}

/** Mono samples of a spoken line. */
export async function speakLine(params: SpeakLineParams): Promise<Float32Array> {
  const { models, textIds, style, settings, signal } = params
  const [modelPath] = models

  const modelId = modelPool.register<InferClient>({
    tool: TOOL,
    modelPath,
    spawn: spawnSessionWorker,
    createClient: (spawn) => {
      return createInferClient({ spawn, tool: TOOL, modelPath })
    },
  })

  return withModel(modelId, async (client: InferClient) => {
    const reply = await client.request({
      message: { modelPath, models, textIds, ...style, ...settings, steps: STEPS, speed: SPEED },
      signal,
    })

    return new Float32Array(InferResultSchema.parse(reply).data)
  })
}
