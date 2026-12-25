import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { SPLIT_INFO, type SplitKind } from '@/core/editor/split-kinds'
import { ModelMissingError } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { isModelInstalled, modelDir } from '../../models/store'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'

const TOOL = 'split-sound'

const PartsReplySchema = z.object({ type: z.literal('parts'), data: z.instanceof(ArrayBuffer) })

async function modelPathOf(kind: SplitKind): Promise<string> {
  const { modelId, modelFile } = SPLIT_INFO[kind]
  const model = findBuiltinModel(modelId)

  if (isNil(model)) {
    throw new HttpError(409, 'This model is not available yet')
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError([model.id])
  }

  return path.join(modelDir(model), modelFile)
}

/** Splits one stretch: left channel then right. Returns part after part in the same order. */
type SplitStretch = (samples: Float32Array<ArrayBuffer>) => Promise<Float32Array>

interface SplitterParams {
  kind: SplitKind
  signal: AbortSignal
}

/** Keeps the model loaded while `run` works, in the same engine pool as every other local tool. */
export async function withSplitter<T>(
  params: SplitterParams,
  run: (split: SplitStretch) => Promise<T>,
): Promise<T> {
  const { kind, signal } = params
  const { input, parts } = SPLIT_INFO[kind]
  const modelPath = await modelPathOf(kind)

  const modelId = modelPool.register<InferClient>({
    tool: TOOL,
    modelPath,
    spawn: () => {
      return spawnEngine(engineEntry(TOOL))
    },
    createClient: (spawn) => {
      return createInferClient({ spawn, tool: TOOL, modelPath })
    },
  })

  return withModel(modelId, (client: InferClient) => {
    return run(async (samples) => {
      signal.throwIfAborted()

      const reply = await client.request({
        message: { type: 'split', modelPath, input, parts: parts.length, samples: samples.buffer },
        signal,
      })

      return new Float32Array(PartsReplySchema.parse(reply).data)
    })
  })
}
