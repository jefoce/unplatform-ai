import 'server-only'

import { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { MATTING_DYNAMIC_SIDE_PX, MATTING_SESSION_IDLE_MS } from '@/core/constants'
import type { MattingFit, MattingKernel, MattingNormalization } from '@/core/models/model-types'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import { modelMissingError } from '@/core/tools/tool-types'

import { globalState } from '../../global-state'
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
  spawn?: () => Worker
}

export class ModelMissingError extends Error {
  readonly modelId: string

  constructor(modelId: string) {
    super(modelMissingError(modelId))
    this.name = 'ModelMissingError'
    this.modelId = modelId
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

function spawnSessionWorker(): Worker {
  return new Worker(new URL('./session-worker.mjs', import.meta.url))
}

interface SessionClientParams {
  spawn: () => Worker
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
          idleMs: MATTING_SESSION_IDLE_MS,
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
      idleMs: MATTING_SESSION_IDLE_MS,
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

const modelClients = globalState<Map<string, SessionClient>>('mattingSessionClients', () => {
  return new Map()
})

function executorFor(client: SessionClient): MattingExecutor {
  return {
    async modelInfo(): Promise<MattingModelInfo> {
      return client.modelInfo()
    },
    async runMask(input: PixelBuffer, inputKey?: string): Promise<MattingMask> {
      return client.runMask(input, inputKey)
    },
  }
}

export function createMattingSessionExecutor(
  params: MattingSessionExecutorParams,
): MattingExecutor {
  const { modelPath, normalization, fit, kernel, spawn } = params

  if (!isNil(spawn)) {
    return executorFor(createSessionClient({ spawn, modelPath, normalization, fit, kernel }))
  }

  let client = modelClients.get(modelPath)

  if (isNil(client)) {
    client = createSessionClient({
      spawn: spawnSessionWorker,
      modelPath,
      normalization,
      fit,
      kernel,
    })

    modelClients.set(modelPath, client)
  }

  return executorFor(client)
}
