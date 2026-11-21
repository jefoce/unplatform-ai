// @ts-check
import { parentPort } from 'node:worker_threads'

import * as ort from 'onnxruntime-node'

import { createSession, cpuOptions, messageOf, runWithFallback } from './session.mjs'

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
 * @param {ModelSession[] | null} sessions
 * @returns {Promise<void>}
 */
async function releaseSessions(sessions) {
  if (!sessions) return

  for (const model of sessions) {
    await model.session.release()
  }
}

/**
 * Starts one ONNX session host for a worker role.
 * The role owns the wire messages, the core owns sessions, idle unload and errors.
 * @param {StartWorkerParams} params
 */
export function startWorker(params) {
  const { tool, executionProviders, handle } = params
  /** @type {ModelSession[] | null} */
  let current = null
  let sessionKey = ''
  /** @type {ReturnType<typeof setTimeout> | null} */
  let idleTimer = null

  function clearIdle() {
    if (idleTimer === null) return

    clearTimeout(idleTimer)
    idleTimer = null
  }

  async function dispose() {
    clearIdle()

    const previous = current

    current = null
    sessionKey = ''

    await releaseSessions(previous)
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
   * @returns {import('./session.mjs').SessionOptions}
   */
  function providerOptions() {
    const providers = executionProviders()

    if (providers.length === 0) return cpuOptions()

    return { executionProviders: providers }
  }

  /**
   * Opens the sessions for this role, or reuses the cached pair.
   * @param {string[]} models
   * @param {boolean} [forceCpu]
   * @returns {Promise<ModelSession[]>}
   */
  async function init(models, forceCpu = false) {
    const key = models.join('\n')
    const epUsed = current?.[0]?.epUsed

    if (current && key === sessionKey && (!forceCpu || epUsed === 'cpu')) return current

    await dispose()

    const options = forceCpu ? cpuOptions() : providerOptions()
    /** @type {ModelSession[]} */
    const opened = []

    for (const modelPath of models) {
      opened.push(await createSession({ ort, modelPath, options, tool }))
    }

    current = opened
    sessionKey = key

    return current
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
  const core = { init, run, dispose, armIdle, clearIdle }

  /**
   * @param {unknown} message
   */
  function handleMessage(message) {
    const id = /** @type {{ id?: number | null } | null | undefined} */ (message)?.id ?? null

    handle(core, message)
      .then((reply) => {
        parentPort?.postMessage(reply.result, reply.transfer)
      })
      .catch((error) => {
        parentPort?.postMessage({ type: 'error', id, message: messageOf(error) })
      })
  }

  parentPort?.on('message', handleMessage)
}
