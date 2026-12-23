// @ts-check
import { isEmpty } from 'lodash-es'

import { cpuOptions, createSession } from './session.mjs'

/**
 * @typedef {import('./worker-core.mjs').ModelSession} ModelSession
 * @typedef {{ key: string, tensor: import('onnxruntime-node').Tensor }} TensorEntry
 *
 * @typedef {object} ServerParams
 * @property {typeof import('onnxruntime-node')} ort
 * @property {string} tool
 * @property {(modelPath: string, override?: { device: 'auto' | 'cpu' | 'coreml' | 'dml' | 'cuda', deviceId?: number }, job?: { frameCount: number }) => (string | import('./session.mjs').ExecutionProviderConfig)[]} executionProviders
 * @property {(modelPath: string) => number} intraOpNumThreads
 * @property {typeof createSession} [openSession]
 *
 * @typedef {object} OnnxSessionServer
 * @property {(models: string[], forceCpu?: boolean, job?: { frameCount: number }) => Promise<ModelSession[]>} open
 * @property {() => Promise<void>} release
 * @property {(key: string) => boolean} hasTensor
 * @property {(key: string, build: () => import('onnxruntime-node').Tensor) => import('onnxruntime-node').Tensor} tensor
 */

/**
 * Last input tensor kept per worker, keyed by the source that built it.
 * @returns {{ has: (key: string) => boolean, get: (key: string, build: () => import('onnxruntime-node').Tensor) => import('onnxruntime-node').Tensor, clear: () => void }}
 */
export function createTensorCache() {
  /** @type {TensorEntry | null} */
  let entry = null

  return {
    has: (key) => entry !== null && entry.key === key,
    get: (key, build) => {
      if (entry !== null && entry.key === key) return entry.tensor

      const tensor = build()

      entry = { key, tensor }

      return tensor
    },
    clear: () => {
      entry = null
    },
  }
}

/**
 * One ONNX session server for a worker role.
 * Keeps the sessions and the last input tensor, so a repeated inference on the
 * same input skips the transfer and the normalization loop.
 * @param {ServerParams} params
 * @returns {OnnxSessionServer}
 */
export function createOnnxSessionServer(params) {
  const { ort, tool, executionProviders, intraOpNumThreads, openSession = createSession } = params
  /** @type {ModelSession[] | null} */
  let sessions = null
  let sessionKey = ''
  const tensors = createTensorCache()

  /**
   * @param {string} modelPath
   * @param {{ frameCount: number }} [job]
   * @returns {import('./session.mjs').SessionOptions}
   */
  function providerOptions(modelPath, job) {
    const providers = executionProviders(modelPath, undefined, job)
    const threads = intraOpNumThreads(modelPath)

    if (isEmpty(providers)) return cpuOptions(threads)

    return { executionProviders: providers, intraOpNumThreads: threads }
  }

  async function release() {
    const previous = sessions

    sessions = null
    sessionKey = ''
    tensors.clear()

    if (!previous) return

    for (const model of previous) {
      await model.session.release()
    }
  }

  /**
   * @param {{ frameCount: number }} [job]
   * @returns {'video' | 'image'}
   */
  function jobKey(job) {
    return job && job.frameCount > 1 ? 'video' : 'image'
  }

  /**
   * @param {string} key
   * @param {boolean} forceCpu
   * @returns {ModelSession[] | null}
   */
  function cachedSessions(key, forceCpu) {
    const epUsed = sessions?.[0]?.epUsed

    if (!sessions || key !== sessionKey || (forceCpu && epUsed !== 'cpu')) {
      return null
    }

    return sessions
  }

  /**
   * @param {string[]} models
   * @param {boolean} forceCpu
   * @param {{ frameCount: number }} [job]
   * @returns {Promise<ModelSession[]>}
   */
  async function openAll(models, forceCpu, job) {
    /** @type {ModelSession[]} */
    const opened = []

    try {
      for (const modelPath of models) {
        const options = forceCpu
          ? cpuOptions(intraOpNumThreads(modelPath))
          : providerOptions(modelPath, job)

        opened.push(await openSession({ ort, modelPath, options, tool }))
      }
    } catch (error) {
      // A partial open leaves the earlier sessions holding memory.
      for (const model of opened) {
        await model.session.release()
      }

      throw error
    }

    return opened
  }

  /**
   * Opens the sessions for this role, or reuses the cached set.
   * @param {string[]} models
   * @param {boolean} [forceCpu]
   * @param {{ frameCount: number }} [job]
   * @returns {Promise<ModelSession[]>}
   */
  async function open(models, forceCpu = false, job) {
    const key = `${models.join('\n')}\n${jobKey(job)}`
    const cached = cachedSessions(key, forceCpu)

    if (cached) {
      return cached
    }

    await release()

    const opened = await openAll(models, forceCpu, job)

    sessions = opened
    sessionKey = key

    return sessions
  }

  /**
   * @param {string} key
   * @returns {boolean}
   */
  function hasTensor(key) {
    return tensors.has(key)
  }

  /**
   * @param {string} key
   * @param {() => import('onnxruntime-node').Tensor} build
   * @returns {import('onnxruntime-node').Tensor}
   */
  function tensor(key, build) {
    return tensors.get(key, build)
  }

  return { open, release, hasTensor, tensor }
}
