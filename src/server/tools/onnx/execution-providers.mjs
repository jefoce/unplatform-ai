// @ts-check
import os from 'node:os'
import path from 'node:path'

import { MODEL_PROVIDERS, MODEL_THREADS } from './model-providers.generated.mjs'

/**
 * @typedef {{ name: string, deviceId?: number }} ProviderConfig
 * @typedef {'auto' | 'cpu' | 'coreml' | 'dml' | 'cuda'} EngineDevice
 * @typedef {{ device: EngineDevice, deviceId?: number }} EngineDeviceSetting
 */

/**
 * Model id from the installed folder, which is named after the manifest id.
 * @param {string} modelPath
 * @returns {string}
 */
function modelIdOf(modelPath) {
  return path.basename(path.dirname(modelPath))
}

/**
 * The measured provider for this model on this platform, else cpu.
 * @param {string} modelPath
 * @returns {{ provider: string, deviceId?: number }}
 */
function autoProvider(modelPath) {
  const id = modelIdOf(modelPath)
  const entry = MODEL_PROVIDERS[id]?.[process.platform]

  return entry ?? { provider: 'cpu' }
}

/**
 * @param {{ provider: string, deviceId?: number }} setting
 * @returns {(string | ProviderConfig)[]}
 */
function providerList(setting) {
  const { provider, deviceId } = setting

  if (provider === 'cpu') {
    return []
  }

  if (provider === 'coreml' && process.platform === 'darwin') {
    return [{ name: 'coreml' }, 'cpu']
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
 * @returns {(string | ProviderConfig)[]}
 */
export function executionProvidersFor(modelPath, override) {
  const setting = override ?? processDeviceOverride()

  if (setting && setting.device !== 'auto') {
    return providerList({ provider: setting.device, deviceId: setting.deviceId })
  }

  return providerList(autoProvider(modelPath))
}

/**
 * Half the logical CPUs matches the physical core count the bench used.
 * @returns {number}
 */
export function defaultIntraOpThreads() {
  return Math.max(1, Math.floor(os.availableParallelism() / 2))
}

/**
 * Threads for one model. The manifest value wins, else the measured default.
 * @param {string} modelPath
 * @returns {number}
 */
export function intraOpThreadsFor(modelPath) {
  return MODEL_THREADS[modelIdOf(modelPath)] ?? defaultIntraOpThreads()
}
