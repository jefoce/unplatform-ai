import 'server-only'

import path from 'node:path'
import { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { MATTING_DYNAMIC_SIDE_PX, MATTING_SESSION_IDLE_MS } from '@/core/constants'
import type { MattingFit, MattingKernel, MattingNormalization } from '@/core/models/model-types'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import { modelMissingError } from '@/core/tools/tool-types'

import { globalState } from '../../global-state'
import type { MattingExecutor, MattingMask, MattingModelInfo } from './engine'

const WORKER_FILE = path.join(
  process.cwd(),
  'src',
  'server',
  'tools',
  'matting',
  'session-worker.mjs',
)

const SessionResultSchema = z.object({
  type: z.literal('result'),
  id: z.number(),
  width: z.number(),
  height: z.number(),
  epUsed: z.string(),
  data: z.instanceof(ArrayBuffer),
})

const SessionMetaSchema = z.object({
  type: z.literal('meta'),
  id: z.number(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  epUsed: z.string(),
})

const SessionErrorSchema = z.object({
  type: z.literal('error'),
  id: z.number(),
  message: z.string(),
})

const SessionReplySchema = z.union([SessionResultSchema, SessionMetaSchema, SessionErrorSchema])

type SessionReply = z.infer<typeof SessionReplySchema>

interface PendingReply {
  resolve: (reply: SessionReply) => void
  reject: (error: Error) => void
}

interface SessionState {
  width: number | null
  height: number | null
  epUsed: string | null
}

interface SessionChannel {
  send: (message: Record<string, unknown>, transfer: ArrayBuffer[]) => Promise<SessionReply>
}

interface SessionClient {
  modelInfo: () => Promise<MattingModelInfo>
  runMask: (input: PixelBuffer) => Promise<MattingMask>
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

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value
  }

  return new Error(String(value))
}

function spawnSessionWorker(): Worker {
  return new Worker(WORKER_FILE)
}

function createWorkerChannel(
  spawn: () => Worker,
  onReply: (reply: SessionReply) => void,
): SessionChannel {
  const pending = new Map<number, PendingReply>()
  let worker: Worker | null = null
  let nextId = 1

  function failAll(error: Error): void {
    worker = null

    for (const request of pending.values()) {
      request.reject(error)
    }

    pending.clear()
  }

  function handleMessage(value: unknown): void {
    const parsed = SessionReplySchema.safeParse(value)

    if (!parsed.success) {
      return
    }

    const reply = parsed.data
    const request = pending.get(reply.id)

    if (isNil(request)) {
      return
    }

    pending.delete(reply.id)

    if (reply.type === 'error') {
      request.reject(new Error(reply.message))

      return
    }

    onReply(reply)
    request.resolve(reply)
  }

  function ensureWorker(): Worker {
    if (!isNil(worker)) {
      return worker
    }

    const created = spawn()

    created.unref()
    created.on('message', handleMessage)

    created.on('error', (error) => {
      failAll(toError(error))
    })

    created.on('exit', (code) => {
      failAll(new Error(`The matting worker exited with code ${code}`))
    })

    worker = created

    return created
  }

  async function send(
    message: Record<string, unknown>,
    transfer: ArrayBuffer[],
  ): Promise<SessionReply> {
    const target = ensureWorker()
    const id = nextId

    nextId += 1

    return new Promise<SessionReply>((resolve, reject) => {
      pending.set(id, { resolve, reject })

      try {
        target.postMessage({ ...message, id }, transfer)
      } catch (error) {
        pending.delete(id)
        reject(toError(error))
      }
    })
  }

  return { send }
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
  const state: SessionState = { width: null, height: null, epUsed: null }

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

  async function runMask(input: PixelBuffer): Promise<MattingMask> {
    const bytes = new Uint8Array(input.data)

    const reply = await channel.send(
      {
        type: 'mask',
        modelPath,
        normalization,
        idleMs: MATTING_SESSION_IDLE_MS,
        width: input.width,
        height: input.height,
        channels: input.channels,
        data: bytes.buffer,
      },
      [bytes.buffer],
    )

    if (reply.type !== 'result') {
      throw new Error('The matting worker returned the wrong reply for a mask')
    }

    return {
      width: reply.width,
      height: reply.height,
      data: new Float32Array(reply.data),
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
    async runMask(input: PixelBuffer): Promise<MattingMask> {
      return client.runMask(input)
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
