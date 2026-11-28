// @ts-check
import path from 'node:path'

import { MODEL_PROVIDERS } from './model-providers.generated.mjs'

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
    return ['cpu']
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

  return ['cpu']
}

/**
 * Execution providers for one model. A manual device overrides the table.
 * @param {string} modelPath
 * @param {EngineDeviceSetting} [override]
 * @returns {(string | ProviderConfig)[]}
 */
export function executionProvidersFor(modelPath, override) {
  if (override && override.device !== 'auto') {
    return providerList({ provider: override.device, deviceId: override.deviceId })
  }

  return providerList(autoProvider(modelPath))
}
