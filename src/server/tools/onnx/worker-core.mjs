// @ts-check
import './early-priority.mjs'

import { parentPort } from 'node:worker_threads'

import { onnxModuleSpecifier } from './onnx-module.mjs'
import { assertLoadedRuntime } from './runtime-guard.mjs'
import { messageOf, runWithFallback } from './session.mjs'
import { createOnnxSessionServer } from './session-server.mjs'

const ort = await import(onnxModuleSpecifier())

assertLoadedRuntime()

/**
 * A worker thread talks over parentPort. A forked engine process talks over
 * the IPC channel. The role code stays the same for both.
 */
const isChildProcess = typeof process.send === 'function'

/**
 * @param {unknown} message
 * @param {import('node:worker_threads').Transferable[]} [transfer]
 */
function postMessage(message, transfer) {
  if (isChildProcess) {
    if (!process.connected) {
      process.exit(0)
    }

    try {
      process.send?.(message)
    } catch {
      process.exit(0)
    }

    return
  }

  parentPort?.postMessage(message, transfer)
}
/**
 * @param {(message: unknown) => void} handler
 */
function listen(handler) {
  if (isChildProcess) {
    process.on('message', handler)
    return
  }

  parentPort?.on('message', handler)
}

function closeChannel() {
  if (isChildProcess) {
    process.disconnect?.()
    return
  }

  parentPort?.close()
}

/**
 * @typedef {{ session: import('onnxruntime-node').InferenceSession, epUsed: string }} ModelSession
 */

/**
 * @typedef {object} WorkerCore
 * @property {(models: string[], forceCpu?: boolean, job?: { frameCount: number }) => Promise<ModelSession[]>} init
 * @property {(params: RunParams) => Promise<RunResult>} run
 * @property {() => Promise<void>} dispose
 * @property {(idleMs?: number) => void} armIdle
 * @property {() => void} clearIdle
 * @property {(key: string) => boolean} hasTensor
 * @property {(key: string, build: () => import('onnxruntime-node').Tensor) => import('onnxruntime-node').Tensor} tensor
 * @property {(id: number, percent: number) => void} progress
 */

/**
 * @typedef {object} RunParams
 * @property {string} modelPath
 * @property {string[]} models
 * @property {{ frameCount: number }} [job]
 * @property {(sessions: ModelSession[]) => Promise<unknown>} execute
 * @property {(value: unknown) => boolean} [isUsable]
 */

/**
 * @typedef {object} RunResult
 * @property {unknown} value
 * @property {string} epUsed
 */

/**
 * @typedef {object} WorkerReply
 * @property {object} result
 * @property {import('node:worker_threads').Transferable[]} [transfer]
 */

/**
 * @typedef {object} StartWorkerParams
 * @property {string} tool
 * @property {(modelPath: string, override?: { device: 'auto' | 'cpu' | 'coreml' | 'dml' | 'cuda', deviceId?: number }, job?: { frameCount: number }) => (string | import('./session.mjs').ExecutionProviderConfig)[]} executionProviders
 * @property {(modelPath: string) => number} intraOpNumThreads
 * @property {(core: WorkerCore, message: unknown) => Promise<WorkerReply>} handle
 * @property {(core: WorkerCore, message: unknown) => Promise<WorkerReply>} [imageJob]
 */

/**
 * True when a message asks the child to run a whole image tool.
 * @param {unknown} message
 * @returns {boolean}
 */
function isImageJob(message) {
  return /** @type {{ type?: string } | null | undefined} */ (message)?.type === 'image-job'
}

/**
 * @param {{ core: WorkerCore, handle: (core: WorkerCore, message: unknown) => Promise<WorkerReply>, imageJob?: (core: WorkerCore, message: unknown) => Promise<WorkerReply>, dispose: () => Promise<void> }} params
 * @returns {(message: unknown) => void}
 */
function createMessageHandler(params) {
  const { core, handle, imageJob, dispose } = params

  return (message) => {
    const type = /** @type {{ type?: string } | null | undefined} */ (message)?.type
    const id = /** @type {{ id?: number | null } | null | undefined} */ (message)?.id ?? null

    if (type === 'close') {
      dispose()
        .catch(() => {})
        .finally(() => {
          closeChannel()
        })

      return
    }

    const dispatcher = isImageJob(message) ? (imageJob ?? handle) : handle

    dispatcher(core, message)
      .then((reply) => {
        postMessage({ ...reply.result, rss: process.memoryUsage().rss }, reply.transfer)
      })
      .catch((error) => {
        const code = /** @type {{ code?: string }} */ (error).code

        postMessage({
          type: 'error',
          id,
          message: messageOf(error),
          code,
          rss: process.memoryUsage().rss,
        })
      })
  }
}

/**
 * Starts one ONNX session host for a worker role.
 * The role owns the wire messages, the server owns sessions, tensors and idle unload.
 * @param {StartWorkerParams} params
 */
export function startWorker(params) {
  const { tool, executionProviders, intraOpNumThreads, handle, imageJob } = params
  const server = createOnnxSessionServer({ ort, tool, executionProviders, intraOpNumThreads })
  /** @type {ReturnType<typeof setTimeout> | null} */
  let idleTimer = null

  function clearIdle() {
    if (idleTimer === null) return

    clearTimeout(idleTimer)
    idleTimer = null
  }

  async function dispose() {
    clearIdle()
    await server.release()

    if (isChildProcess) process.exit(0)
  }

  /**
   * @param {number} [idleMs]
   */
  function armIdle(idleMs) {
    clearIdle()

    // The parent pool evicts the child anyway, so a missing delay just skips the backup timer.
    if (typeof idleMs !== 'number' || !Number.isFinite(idleMs) || idleMs <= 0) {
      return
    }

    const timer = setTimeout(() => {
      void dispose()
    }, idleMs)

    timer.unref()
    idleTimer = timer
  }

  /**
   * @param {string[]} models
   * @param {boolean} [forceCpu]
   * @param {{ frameCount: number }} [job]
   * @returns {Promise<ModelSession[]>}
   */
  async function init(models, forceCpu = false, job) {
    return server.open(models, forceCpu, job)
  }

  /**
   * @param {RunParams} runParams
   * @returns {Promise<RunResult>}
   */
  async function run(runParams) {
    return runWithFallback({
      tool,
      modelPath: runParams.modelPath,
      open: async (forceCpu) => {
        const sessions = await init(runParams.models, forceCpu, runParams.job)

        return { sessions, epUsed: sessions[0]?.epUsed ?? 'cpu' }
      },
      run: (state) => {
        return runParams.execute(state.sessions)
      },
      isUsable: runParams.isUsable,
      close: dispose,
    })
  }

  /** @type {WorkerCore} */
  const core = {
    init,
    run,
    dispose,
    armIdle,
    clearIdle,
    hasTensor: server.hasTensor,
    tensor: server.tensor,
    progress: (id, percent) => {
      postMessage({ type: 'progress', id, percent })
    },
  }

  const handleMessage = createMessageHandler({ core, handle, imageJob, dispose })

  listen(handleMessage)

  if (isChildProcess) {
    postMessage({ type: 'ready', tool })

    process.on('disconnect', () => {
      process.exit(0)
    })
  }
}
