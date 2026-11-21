import path from 'node:path'

/**
 * First provider in the list, or cpu when the list is empty.
 */
export function providerName(options) {
  const [first] = options.executionProviders ?? []

  return first ?? 'cpu'
}

/**
 * CPU options every tool uses. Arena and memory pattern stay off.
 */
export function cpuOptions() {
  return { executionProviders: ['cpu'], enableCpuMemArena: false, enableMemPattern: false }
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function logFallback(tool, modelPath, failedProvider, error) {
  const modelId = path.basename(path.dirname(modelPath))

  console.warn(
    `[${tool}] ${modelId} failed on ${failedProvider}, retrying with cpu. ${messageOf(error)}`,
  )
}

/**
 * Creates a session with the preferred providers and falls back to cpu once.
 * A model that cannot build on an accelerator never breaks the tool.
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

    const session = await ort.InferenceSession.create(modelPath, cpuOptions())

    return { session, epUsed: 'cpu' }
  }
}

/**
 * Runs once on the open session and retries on cpu after a first-run failure.
 * open receives true when the retry needs cpu. isUsable rejects a flat result
 * from an accelerator, which some providers return without an error.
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
 * Fixed height and width from the input metadata, else the dynamic fallback side.
 */
export function modelInputSize(session, fallbackSide) {
  const metadata = session.inputMetadata?.[0]
  const shape = metadata?.isTensor ? metadata.shape : []
  const height = shape?.[2]
  const width = shape?.[3]
  const isFixed = Number.isInteger(height) && Number.isInteger(width) && height > 0 && width > 0

  if (!isFixed) {
    return { width: fallbackSide, height: fallbackSide }
  }

  return { width, height }
}
