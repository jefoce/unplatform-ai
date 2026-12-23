// @ts-check
import path from 'node:path'

/**
 * @typedef {{ name: string, deviceId?: number }} ExecutionProviderConfig
 *
 * @typedef {object} SessionOptions
 * @property {readonly (string | ExecutionProviderConfig)[]} [executionProviders]
 * @property {number} [intraOpNumThreads]
 * @property {boolean} [enableCpuMemArena]
 * @property {boolean} [enableMemPattern]
 */

/**
 * First provider in the list, or cpu when the list is empty.
 * @param {SessionOptions} options
 * @returns {string}
 */
function providerName(options) {
  const [first] = options.executionProviders ?? []

  if (typeof first === 'string') return first

  return first?.name ?? 'cpu'
}

/**
 * CPU options every tool uses. Arena and memory pattern stay off.
 * @param {number} [intraOpNumThreads]
 * @returns {SessionOptions}
 */
export function cpuOptions(intraOpNumThreads) {
  return {
    executionProviders: ['cpu'],
    intraOpNumThreads,
    enableCpuMemArena: false,
    enableMemPattern: false,
  }
}

/**
 * @param {unknown} error
 * @returns {string}
 */
export function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * @param {string} tool
 * @param {string} modelPath
 * @param {string} failedProvider
 * @param {unknown} error
 */
function logFallback(tool, modelPath, failedProvider, error) {
  const modelId = path.basename(path.dirname(modelPath))

  console.warn(
    `[${tool}] ${modelId} failed on ${failedProvider}, retrying with cpu. ${messageOf(error)}`,
  )
}

/**
 * Creates a session with the preferred providers and falls back to cpu once.
 * A model that cannot build on an accelerator never breaks the tool.
 * @template {object} TSession
 * @param {object} params
 * @param {{ InferenceSession: { create: (modelPath: string, options: SessionOptions) => Promise<TSession> } }} params.ort
 * @param {string} params.modelPath
 * @param {SessionOptions} params.options
 * @param {string} params.tool
 * @returns {Promise<{ session: TSession, epUsed: string }>}
 */
export async function createSession(params) {
  const { ort, modelPath, options, tool } = params

  try {
    const session = await ort.InferenceSession.create(modelPath, options)

    return { session, epUsed: providerName(options) }
  } catch (error) {
    if (providerName(options) === 'cpu') {
      throw error
    }

    logFallback(tool, modelPath, providerName(options), error)

    const session = await ort.InferenceSession.create(
      modelPath,
      cpuOptions(options.intraOpNumThreads),
    )

    return { session, epUsed: 'cpu' }
  }
}

/**
 * Runs once on the open session and retries on cpu after a first-run failure.
 * open receives true when the retry needs cpu. isUsable rejects a flat result
 * from an accelerator, which some providers return without an error.
 * @template T
 * @template {{ epUsed: string }} TState
 * @param {object} params
 * @param {string} params.tool
 * @param {string} params.modelPath
 * @param {(forceCpu: boolean) => Promise<TState>} params.open
 * @param {(state: TState) => Promise<T>} params.run
 * @param {() => Promise<void>} params.close
 * @param {(value: T) => boolean} [params.isUsable]
 * @returns {Promise<{ value: T, epUsed: string }>}
 */
export async function runWithFallback(params) {
  const { open, run, close, tool, modelPath, isUsable } = params
  const first = await open(false)

  try {
    const value = await run(first)

    if (isUsable === undefined || isUsable(value) || first.epUsed === 'cpu') {
      return { value, epUsed: first.epUsed }
    }

    logFallback(tool, modelPath, first.epUsed, new Error('the result is unusable'))
    await close()

    const retried = await open(true)

    return { value: await run(retried), epUsed: retried.epUsed }
  } catch (error) {
    if (first.epUsed === 'cpu') {
      throw error
    }

    logFallback(tool, modelPath, first.epUsed, error)
    await close()

    const retried = await open(true)

    return { value: await run(retried), epUsed: retried.epUsed }
  }
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isFixedSide(value) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/**
 * Fixed height and width from the input metadata, else the dynamic fallback side.
 * @param {{ inputMetadata?: readonly { isTensor: boolean, shape?: readonly (number | string)[] }[] }} session
 * @param {number} fallbackSide
 * @returns {{ width: number, height: number }}
 */
export function modelInputSize(session, fallbackSide) {
  const metadata = session.inputMetadata?.[0]
  const shape = metadata?.isTensor ? metadata.shape : []
  const height = shape?.[2]
  const width = shape?.[3]

  if (!isFixedSide(height) || !isFixedSide(width)) {
    return { width: fallbackSide, height: fallbackSide }
  }

  return { width, height }
}
