// @ts-check
import { mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { MODEL_PROVIDERS, MODEL_THREADS } from './model-providers.generated.mjs'

/**
 * @typedef {{ name: string, deviceId?: number, coreMlFlags?: number, ModelCacheDirectory?: string }} ProviderConfig
 * @typedef {'auto' | 'cpu' | 'coreml' | 'dml' | 'cuda'} EngineDevice
 * @typedef {{ device: EngineDevice, deviceId?: number }} EngineDeviceSetting
 * @typedef {{ frameCount: number }} EngineJob
 * @typedef {{ provider: string, deviceId?: number, mlProgram?: boolean, videoProvider?: string }} ModelProviderSetting
 */

const COREML_FLAG_ENABLE_ON_SUBGRAPH = 0x002
const COREML_FLAG_CREATE_MLPROGRAM = 0x010
const COREML_MLPROGRAM_FLAGS = COREML_FLAG_ENABLE_ON_SUBGRAPH | COREML_FLAG_CREATE_MLPROGRAM

/**
 * Video CoreML crossover from scripts/engines-bench.mjs on the host.
 * Means are ms per frame at the matting side, create is the one-time CoreML build.
 * @type {Record<string, { cpuMean: number, coremlMean: number, coremlCreate: number }>}
 */
const VIDEO_BENCH = {
  u2net: { cpuMean: 145, coremlMean: 69, coremlCreate: 5690 },
  'isnet-general-use': { cpuMean: 365, coremlMean: 169, coremlCreate: 5764 },
}

/**
 * CoreML pays off only when the saved per-frame time beats its build cost.
 * @param {string} modelId
 * @param {number} frameCount
 * @returns {boolean}
 */
function videoCoreMlPays(modelId, frameCount) {
  const bench = VIDEO_BENCH[modelId]

  if (!bench) {
    return false
  }

  return frameCount * (bench.cpuMean - bench.coremlMean) > bench.coremlCreate
}

/**
 * Model id from the installed folder, which is named after the manifest id.
 * @param {string} modelPath
 * @returns {string}
 */
function modelIdOf(modelPath) {
  return path.basename(path.dirname(modelPath))
}

/**
 * The compiled CoreML model store inside the app data folder.
 * @returns {string}
 */
function mlProgramCacheDir() {
  const override = process.env.STORAGE_ROOT?.trim()
  const root = override && override !== '' ? override : path.join(os.homedir(), '.unplatform-ai')

  return path.join(root, '.cache', 'coreml', 'mlprogram')
}

/**
 * The measured provider for this model on this platform, else cpu.
 * A video job uses the provider the frame formula picks over a whole clip.
 * @param {string} modelPath
 * @param {EngineJob} [job]
 * @returns {ModelProviderSetting}
 */
function autoProvider(modelPath, job) {
  const id = modelIdOf(modelPath)
  const entry = MODEL_PROVIDERS[id]?.[process.platform]

  if (!entry) {
    return { provider: 'cpu' }
  }

  if (job && job.frameCount > 1 && entry.videoProvider) {
    if (videoCoreMlPays(id, job.frameCount)) {
      return { ...entry, provider: entry.videoProvider }
    }
  }

  return entry
}

/**
 * CoreML needs the compiled-model cache to exist before the session builds.
 * @param {boolean} mlProgram
 * @returns {ProviderConfig}
 */
function coreMlProvider(mlProgram) {
  if (!mlProgram) {
    return { name: 'coreml' }
  }

  const ModelCacheDirectory = mlProgramCacheDir()

  mkdirSync(ModelCacheDirectory, { recursive: true })

  return { name: 'coreml', coreMlFlags: COREML_MLPROGRAM_FLAGS, ModelCacheDirectory }
}

/**
 * @param {ModelProviderSetting} setting
 * @returns {(string | ProviderConfig)[]}
 */
function providerList(setting) {
  const { provider, deviceId, mlProgram } = setting

  if (provider === 'cpu') {
    return []
  }

  if (provider === 'coreml' && process.platform === 'darwin') {
    return [coreMlProvider(mlProgram === true), 'cpu']
  }

  if (provider === 'dml' && process.platform === 'win32') {
    return [{ name: 'dml', deviceId }, 'cpu']
  }

  if (provider === 'cuda' && process.platform !== 'darwin') {
    return [{ name: 'cuda', deviceId }, 'cpu']
  }

  return []
}

/**
 * Manual device serialized by the server before it forks the worker.
 * @returns {EngineDeviceSetting | null}
 */
function processDeviceOverride() {
  const raw = process.env.UNPLATFORM_ENGINE_DEVICE

  if (!raw) {
    return null
  }

  try {
    const value = JSON.parse(raw)

    if (!value || typeof value.device !== 'string' || value.device === 'auto') {
      return null
    }

    const deviceId = typeof value.deviceId === 'number' ? value.deviceId : undefined

    return { device: /** @type {EngineDevice} */ (value.device), deviceId }
  } catch {
    return null
  }
}

/**
 * Execution providers for one model. A manual device overrides the table.
 * @param {string} modelPath
 * @param {EngineDeviceSetting} [override]
 * @param {EngineJob} [job]
 * @returns {(string | ProviderConfig)[]}
 */
export function executionProvidersFor(modelPath, override, job) {
  const setting = override ?? processDeviceOverride()

  if (setting && setting.device !== 'auto') {
    return providerList({ provider: setting.device, deviceId: setting.deviceId })
  }

  return providerList(autoProvider(modelPath, job))
}

/**
 * Test-only thread mode from the environment. Off unless E2E is set.
 * @param {Record<string, string | undefined>} [env]
 * @returns {'half' | 'cap' | null}
 */
export function threadModeFromEnv(env = process.env) {
  if (env.E2E !== '1') {
    return null
  }

  const value = env.E2E_ENGINE_THREADS

  if (value === 'half' || value === 'cap') {
    return value
  }

  return null
}

/**
 * Absolute thread cap the E2E cap mode measures against half.
 * Half already leaves at least two cores free, so a fixed low cap is the
 * only mode that actually differs on a wide machine.
 */
const E2E_THREAD_CAP = 4

/**
 * Half the logical CPUs matches the physical core count the bench used.
 * Half already leaves at least two cores free for the server and the web view.
 * The test-only cap mode lowers that to an absolute thread count.
 * @param {number} [cores]
 * @param {'half' | 'cap' | null} [mode]
 * @returns {number}
 */
export function defaultIntraOpThreads(
  cores = os.availableParallelism(),
  mode = threadModeFromEnv(),
) {
  const half = Math.max(1, Math.floor(cores / 2))

  if (mode === 'cap') {
    return Math.max(1, Math.min(half, E2E_THREAD_CAP))
  }

  return half
}

/**
 * Threads for one model. The manifest value wins, else the measured default.
 * @param {string} modelPath
 * @returns {number}
 */
export function intraOpThreadsFor(modelPath) {
  return MODEL_THREADS[modelIdOf(modelPath)] ?? defaultIntraOpThreads()
}
