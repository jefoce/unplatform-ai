import 'server-only'

import { isNil } from 'lodash-es'

import { MATTING_DYNAMIC_SIDE_PX } from '@/core/constants'
import type { MattingFit, MattingKernel, MattingNormalization } from '@/core/models/model-types'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import { ModelMissingError as CoreModelMissingError } from '@/core/tools/tool-errors'

import { type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { modelPool, withModel } from '../onnx/model-pool'
import type { MattingExecutor, MattingMask, MattingModelInfo } from './engine'
import { createWorkerChannel, SessionReplyError } from './wire'

interface SessionState {
  width: number | null
  height: number | null
  epUsed: string | null
  lastInputKey: string | null
}

interface SessionClient {
  modelInfo: () => Promise<MattingModelInfo>
  runMask: (input: PixelBuffer, inputKey?: string) => Promise<MattingMask>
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
}

interface MaskReply {
  width: number
  height: number
  data: ArrayBuffer
}

function maskOf(reply: MaskReply): MattingMask {
  return { width: reply.width, height: reply.height, data: new Float32Array(reply.data) }
}

function spawnSessionWorker(): EngineWorker {
  return spawnEngine(new URL('./session-worker.mjs', import.meta.url))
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

  const channel = createWorkerChannel(spawn, (reply) => {
    if (reply.type === 'error') {
      return
    }

    if (reply.type === 'meta') {
      state.width = reply.width
      state.height = reply.height
    }

    state.epUsed = reply.epUsed
  })

  async function modelInfo(): Promise<MattingModelInfo> {
    if (isNil(state.width) || isNil(state.height)) {
      const reply = await channel.send(
        {
          type: 'describe',
          modelPath,
          fallbackSide: MATTING_DYNAMIC_SIDE_PX,
        },
        [],
      )

      if (reply.type !== 'meta') {
        throw new Error('The matting worker returned the wrong reply for model info')
      }
    }

    if (isNil(state.width) || isNil(state.height) || isNil(state.epUsed)) {
      throw new Error('The matting worker returned no model info')
    }

    return { width: state.width, height: state.height, epUsed: state.epUsed, fit, kernel }
  }

  async function sendMask(params: SendMaskParams): Promise<MattingMask> {
    const { input, inputKey, isReuse } = params
    const bytes = new Uint8Array(input.data)

    const body = {
      type: 'mask',
      modelPath,
      normalization,
      inputKey,
      width: input.width,
      height: input.height,
      channels: input.channels,
    }

    const payload: Record<string, unknown> = { ...body }
    let transfer: ArrayBuffer[] = []

    if (isReuse) {
      payload.reuse = true
    } else {
      payload.data = bytes.buffer
      transfer = [bytes.buffer]
    }

    const reply = await channel.send(payload, transfer)

    if (reply.type !== 'result') {
      throw new Error('The matting worker returned the wrong reply for a mask')
    }

    return maskOf(reply)
  }

  async function runMask(input: PixelBuffer, inputKey?: string): Promise<MattingMask> {
    const isReusable = !isNil(inputKey) && inputKey === state.lastInputKey

    try {
      const mask = await sendMask({ input, inputKey, isReuse: isReusable })

      state.lastInputKey = inputKey ?? null

      return mask
    } catch (error) {
      const isStaleTensor =
        isReusable && error instanceof SessionReplyError && error.code === 'tensor-missing'

      if (!isStaleTensor) {
        throw error
      }

      const mask = await sendMask({ input, inputKey, isReuse: false })

      state.lastInputKey = inputKey ?? null

      return mask
    }
  }

  return { modelInfo, runMask }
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
    async runMask(input: PixelBuffer, inputKey?: string): Promise<MattingMask> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runMask(input, inputKey)
      })
    },
  }
}
