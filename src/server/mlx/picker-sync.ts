import 'server-only'

import { isNil } from 'lodash-es'

import { clearModelCatalog } from '../catalog/model-catalog'
import { probeEnabledEndpoints } from '../health/endpoint-probe'
import { resetCustomProviders } from '../providers/registry'
import { listInstalledModels } from './installed-models'
import { mlxSystemEndpoint } from './system-endpoint'

/** The endpoint exists only while there is something to pick. */
export async function syncEndpoint(): Promise<void> {
  const models = await listInstalledModels()

  mlxSystemEndpoint.isEnabled = models.some((model) => {
    return !isNil(model.installedAt) && isNil(model.lora)
  })

  refreshPicker()
  await probeEnabledEndpoints()
}

export function refreshPicker(): void {
  resetCustomProviders()
  clearModelCatalog()
}

/** Runs when a download is complete. */
export function handleInstalled(): void {
  void syncEndpoint().catch(logSyncError)
}

export function logSyncError(error: unknown): void {
  console.error('[mlx] start failed', error)
}
