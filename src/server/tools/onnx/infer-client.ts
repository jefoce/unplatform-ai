import 'server-only'

import { isNil } from 'lodash-es'

import type { EngineWorker } from './engine-process'
import { exitError } from './engine-spawn'
import { createMessageHandler, failAll, type InferState, sendRequest } from './infer-core'
import { inferMessage } from './infer-message'
import {
  type InferInput,
  type InferOutput,
  type InferReply,
  type InferRequest,
  InferResultSchema,
} from './infer-protocol'
import { createInferWorker } from './infer-worker'

interface ClientParams {
  spawn: () => EngineWorker | Promise<EngineWorker>
  tool: string
  modelPath: string
}

export interface InferClient {
  run: (input: InferInput, signal?: AbortSignal) => Promise<InferOutput>
  request: (params: InferRequest) => Promise<InferReply>
}

interface RunOnParams {
  state: InferState
  worker: EngineWorker
  tool: string
  modelPath: string
  failAll: (error: Error) => void
  input: InferInput
  signal?: AbortSignal
}

async function runOn(params: RunOnParams): Promise<InferOutput> {
  const { state, worker, tool, modelPath, failAll: failAllPending, input, signal } = params
  const posted = inferMessage(input, modelPath)

  const reply = await sendRequest({
    state,
    worker,
    tool,
    message: posted.message,
    transfer: posted.transfer,
    signal,
    failAll: failAllPending,
  })

  const parsed = InferResultSchema.safeParse(reply)

  if (!parsed.success) {
    throw new Error(`The ${tool} worker sent an invalid message`)
  }

  return {
    width: parsed.data.width,
    height: parsed.data.height,
    channels: parsed.data.channels,
    dtype: parsed.data.dtype,
    data: parsed.data.data,
    epUsed: parsed.data.epUsed,
  }
}

interface AttachToStateParams {
  state: InferState
  worker: EngineWorker
  tool: string
  listening: WeakSet<EngineWorker>
  failAll: (error: Error) => void
}

function attachToState(params: AttachToStateParams): void {
  const { state, worker, tool, listening, failAll: failAllPending } = params

  if (!listening.has(worker)) {
    listening.add(worker)
    worker.onMessage(createMessageHandler({ state, tool, failAll: failAllPending }))

    worker.onExit((_code) => {
      failAllPending(exitError({ isReady: worker.isReady() }))
    })
  }

  state.worker = worker
}

export function createInferClient(params: ClientParams): InferClient {
  const { spawn, tool, modelPath } = params
  const state: InferState = { worker: null, pending: new Map(), nextId: 0 }
  const listening = new WeakSet<EngineWorker>()

  const failAllPending = (error: Error): void => {
    failAll({ state, error })
  }

  const ensureWorker = createInferWorker({
    spawn,
    getCurrent: () => {
      return state.worker
    },
    onAttach: (worker) => {
      attachToState({ state, worker, tool, listening, failAll: failAllPending })
    },
  })

  async function run(input: InferInput, signal?: AbortSignal): Promise<InferOutput> {
    if (!isNil(signal) && signal.aborted) {
      throw new Error(`The ${tool} run was cancelled`)
    }

    const pending = ensureWorker()

    if (pending instanceof Promise) {
      const worker = await pending

      return runOn({
        state,
        worker,
        tool,
        modelPath,
        failAll: failAllPending,
        input,
        signal,
      })
    }

    return runOn({
      state,
      worker: pending,
      tool,
      modelPath,
      failAll: failAllPending,
      input,
      signal,
    })
  }

  async function request(input: InferRequest): Promise<InferReply> {
    const { message, transfer = [], signal } = input

    if (!isNil(signal) && signal.aborted) {
      throw new Error(`The ${tool} run was cancelled`)
    }

    const pending = ensureWorker()

    if (pending instanceof Promise) {
      const worker = await pending

      return sendRequest({
        state,
        worker,
        tool,
        message,
        transfer,
        signal,
        failAll: failAllPending,
        onProgress: input.onProgress,
      })
    }

    return sendRequest({
      state,
      worker: pending,
      tool,
      message,
      transfer,
      signal,
      failAll: failAllPending,
      onProgress: input.onProgress,
    })
  }

  return { run, request }
}
