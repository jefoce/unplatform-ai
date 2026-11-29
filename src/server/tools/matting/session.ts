import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { MATTING_DYNAMIC_SIDE_PX } from '@/core/constants'
import type { MattingFit, MattingKernel, MattingNormalization } from '@/core/models/model-types'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import { ModelMissingError as CoreModelMissingError } from '@/core/tools/tool-errors'

import { engineEntry, type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { EngineReplyError } from '../onnx/infer-protocol'
import { modelPool, withModel } from '../onnx/model-pool'
import { frameEntryOf, sendGreenBatch } from './green-batch'
import type { RunMaskParams } from './run-params'
import type { MattingExecutor, MattingMask, MattingModelInfo, RunGreenBatchParams } from './types'

const MetaReplySchema = z.object({
  type: z.literal('meta'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  epUsed: z.string(),
})

const MaskReplySchema = z.object({
  type: z.literal('result'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  data: z.instanceof(ArrayBuffer),
})

const MaskEntrySchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  data: z.instanceof(ArrayBuffer),
})

const MaskBatchReplySchema = z.object({
  type: z.literal('maskBatch'),
  epUsed: z.string(),
  masks: z.array(MaskEntrySchema),
})

interface SessionState {
  width: number | null
  height: number | null
  epUsed: string | null
  lastInputKey: string | null
}

interface SessionClient {
  modelInfo: () => Promise<MattingModelInfo>
  runMask: (input: PixelBuffer, params?: RunMaskParams) => Promise<MattingMask>
  runMaskBatch: (inputs: PixelBuffer[], params?: RunMaskParams) => Promise<MattingMask[]>
  runGreenBatch: (params: RunGreenBatchParams) => Promise<Buffer[]>
}

export interface MattingSessionExecutorParams {
  modelPath: string
  normalization: MattingNormalization
  fit: MattingFit
  kernel: MattingKernel
  spawn?: () => EngineWorker
}

export class ModelMissingError extends CoreModelMissingError {
  constructor(modelId: string) {
    super([modelId])
  }

  get modelId(): string {
    return this.models[0]?.id ?? ''
  }
}

interface SendMaskParams {
  input: PixelBuffer
  inputKey: string | undefined
  isReuse: boolean
  signal: AbortSignal | undefined
}

interface RunMaskWithRetryParams {
  state: SessionState
  input: PixelBuffer
  params: RunMaskParams | undefined
  send: (params: SendMaskParams) => Promise<MattingMask>
}

async function runMaskWithRetry(params: RunMaskWithRetryParams): Promise<MattingMask> {
  const { state, input, params: runParams, send } = params
  const inputKey = runParams?.inputKey
  const signal = runParams?.signal
  const isReusable = !isNil(inputKey) && inputKey === state.lastInputKey

  try {
    const mask = await send({ input, inputKey, isReuse: isReusable, signal })

    state.lastInputKey = inputKey ?? null

    return mask
  } catch (error) {
    const isStaleTensor =
      isReusable && error instanceof EngineReplyError && error.code === 'tensor-missing'

    if (!isStaleTensor) {
      throw error
    }

    const mask = await send({ input, inputKey, isReuse: false, signal })

    state.lastInputKey = inputKey ?? null

    return mask
  }
}

interface SendMaskBatchParams {
  client: InferClient
  modelPath: string
  normalization: MattingNormalization
  inputs: PixelBuffer[]
  signal: AbortSignal | undefined
}

async function sendMaskBatch(params: SendMaskBatchParams): Promise<MattingMask[]> {
  const { client, modelPath, normalization, inputs, signal } = params
  const frames = inputs.map(frameEntryOf)

  const transfer = frames.map((frame) => {
    return frame.data
  })

  const reply = await client.request({
    message: { type: 'maskBatch', modelPath, normalization, frames },
    transfer,
    signal,
  })

  const parsed = MaskBatchReplySchema.safeParse(reply)

  if (!parsed.success) {
    throw new Error('The matting worker returned the wrong reply for a mask batch')
  }

  return parsed.data.masks.map((mask) => {
    return {
      width: mask.width,
      height: mask.height,
      data: new Float32Array(mask.data),
    }
  })
}

function spawnSessionWorker(): EngineWorker {
  return spawnEngine(engineEntry('matting'))
}

interface SessionClientParams {
  spawn: () => EngineWorker
  modelPath: string
  normalization: MattingNormalization
  fit: MattingFit
  kernel: MattingKernel
}

function createSessionClient(params: SessionClientParams): SessionClient {
  const { spawn, modelPath, normalization, fit, kernel } = params
  const state: SessionState = { width: null, height: null, epUsed: null, lastInputKey: null }
  const client: InferClient = createInferClient({ spawn, tool: 'matting', modelPath })

  async function modelInfo(): Promise<MattingModelInfo> {
    if (isNil(state.width) || isNil(state.height)) {
      const reply = await client.request({
        message: { type: 'describe', modelPath, fallbackSide: MATTING_DYNAMIC_SIDE_PX },
      })

      const parsed = MetaReplySchema.safeParse(reply)

      if (!parsed.success) {
        throw new Error('The matting worker returned the wrong reply for model info')
      }

      state.width = parsed.data.width
      state.height = parsed.data.height
      state.epUsed = parsed.data.epUsed
    }

    if (isNil(state.width) || isNil(state.height) || isNil(state.epUsed)) {
      throw new Error('The matting worker returned no model info')
    }

    return { width: state.width, height: state.height, epUsed: state.epUsed, fit, kernel }
  }

  async function sendMask(request: SendMaskParams): Promise<MattingMask> {
    const { input, inputKey, isReuse, signal } = request
    const bytes = new Uint8Array(input.data)

    const body: Record<string, unknown> = {
      type: 'mask',
      modelPath,
      normalization,
      inputKey,
      width: input.width,
      height: input.height,
      channels: input.channels,
    }

    let transfer: ArrayBuffer[] = []

    if (isReuse) {
      body.reuse = true
    } else {
      body.data = bytes.buffer
      transfer = [bytes.buffer]
    }

    const reply = await client.request({ message: body, transfer, signal })
    const parsed = MaskReplySchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error('The matting worker returned the wrong reply for a mask')
    }

    return {
      width: parsed.data.width,
      height: parsed.data.height,
      data: new Float32Array(parsed.data.data),
    }
  }

  async function runMaskBatch(
    inputs: PixelBuffer[],
    params?: RunMaskParams,
  ): Promise<MattingMask[]> {
    return sendMaskBatch({
      client,
      modelPath,
      normalization,
      inputs,
      signal: params?.signal,
    })
  }

  async function runMask(input: PixelBuffer, params?: RunMaskParams): Promise<MattingMask> {
    return runMaskWithRetry({ state, input, params, send: sendMask })
  }

  async function runGreenBatch(params: RunGreenBatchParams): Promise<Buffer[]> {
    return sendGreenBatch({ client, modelPath, normalization, params })
  }

  return { modelInfo, runMask, runMaskBatch, runGreenBatch }
}

export function createMattingSessionExecutor(
  params: MattingSessionExecutorParams,
): MattingExecutor {
  const { modelPath, normalization, fit, kernel, spawn } = params

  const modelId = modelPool.register<SessionClient>({
    tool: 'matting',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createSessionClient({ spawn: workerSpawn, modelPath, normalization, fit, kernel })
    },
  })

  return {
    async modelInfo(): Promise<MattingModelInfo> {
      return withModel(modelId, (client: SessionClient) => {
        return client.modelInfo()
      })
    },
    async runMask(input: PixelBuffer, params?: RunMaskParams): Promise<MattingMask> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runMask(input, params)
      })
    },
    async runMaskBatch(inputs: PixelBuffer[], params?: RunMaskParams): Promise<MattingMask[]> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runMaskBatch(inputs, params)
      })
    },
    async runGreenBatch(params: RunGreenBatchParams): Promise<Buffer[]> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runGreenBatch(params)
      })
    },
  }
}
