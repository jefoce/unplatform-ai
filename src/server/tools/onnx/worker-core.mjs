// @ts-check
import { parentPort } from 'node:worker_threads'

import * as ort from 'onnxruntime-node'

import { messageOf, runWithFallback } from './session.mjs'
import { createOnnxSessionServer } from './session-server.mjs'

const DEFAULT_IDLE_MS = 300_000

/**
 * @typedef {{ session: import('onnxruntime-node').InferenceSession, epUsed: string }} ModelSession
 */

/**
 * @typedef {object} WorkerCore
 * @property {(models: string[], forceCpu?: boolean) => Promise<ModelSession[]>} init
 * @property {(params: RunParams) => Promise<RunResult>} run
 * @property {() => Promise<void>} dispose
 * @property {(idleMs?: number) => void} armIdle
 * @property {() => void} clearIdle
 * @property {(key: string) => boolean} hasTensor
 * @property {(key: string, build: () => import('onnxruntime-node').Tensor) => import('onnxruntime-node').Tensor} tensor
 */

/**
 * @typedef {object} RunParams
 * @property {string} modelPath
 * @property {string[]} models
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
 * @property {() => string[]} executionProviders
 * @property {(core: WorkerCore, message: unknown) => Promise<WorkerReply>} handle
 */

/**
 * Starts one ONNX session host for a worker role.
 * The role owns the wire messages, the server owns sessions, tensors and idle unload.
 * @param {StartWorkerParams} params
 */
export function startWorker(params) {
  const { tool, executionProviders, handle } = params
  const server = createOnnxSessionServer({ ort, tool, executionProviders })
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
  }

  /**
   * @param {number} [idleMs]
   */
  function armIdle(idleMs) {
    clearIdle()

    const hasDelay = typeof idleMs === 'number' && Number.isFinite(idleMs) && idleMs > 0
    const delay = hasDelay ? idleMs : DEFAULT_IDLE_MS
    const timer = setTimeout(() => {
      void dispose()
    }, delay)

    timer.unref()
    idleTimer = timer
  }

  /**
   * @param {string[]} models
   * @param {boolean} [forceCpu]
   * @returns {Promise<ModelSession[]>}
   */
  async function init(models, forceCpu = false) {
    return server.open(models, forceCpu)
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
        const sessions = await init(runParams.models, forceCpu)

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
  }

  /**
   * @param {unknown} message
   */
  function handleMessage(message) {
    const type = /** @type {{ type?: string } | null | undefined} */ (message)?.type
    const id = /** @type {{ id?: number | null } | null | undefined} */ (message)?.id ?? null

    if (type === 'close') {
      dispose()
        .catch(() => {})
        .finally(() => {
          parentPort?.close()
        })

      return
    }

    handle(core, message)
      .then((reply) => {
        parentPort?.postMessage(reply.result, reply.transfer)
      })
      .catch((error) => {
        const code = /** @type {{ code?: string }} */ (error).code

        parentPort?.postMessage({ type: 'error', id, message: messageOf(error), code })
      })
  }

  parentPort?.on('message', handleMessage)
}
