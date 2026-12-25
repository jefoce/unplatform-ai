import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { modelPresetOf } from '@/core/mlx/model-options'
import { NO_SETTINGS } from '@/core/mlx/run-settings'

export const MLX_MODEL: MlxInstalledModel = {
  id: 'owner-model',
  repoId: 'owner/model',
  revision: 'a'.repeat(40),
  layoutId: 'flux2-klein',
  runtime: 'mflux',
  base: 'black-forest-labs/FLUX.2-klein-4B',
  kind: 'image',
  name: 'My model',
  icon: 'bfl',
  files: [{ path: 'transformer/0.safetensors', bytes: 1, sha256: null }],
  licenseName: 'apache-2.0',
  acceptedLicenseAt: null,
  addedAt: '2026-12-22T00:00:00.000Z',
  presets: [],
  resolutions: [],
  settings: NO_SETTINGS,
  loadBits: null,
  lora: null,
  isUnverified: false,
  installedAt: '2026-12-22T00:00:00.000Z',
}

export function mlxModelFor(base: string): MlxInstalledModel {
  const kind = modelPresetOf(base)?.kind ?? 'image'

  return { ...MLX_MODEL, base, kind }
}
