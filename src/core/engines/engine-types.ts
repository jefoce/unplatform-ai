import type { ModelLicense } from '../models/model-constants'
import type { ModelErrorKind, ModelInstallState } from '../models/model-types'
import type { EnginePackPlatform, EnginePackProvider } from './engine-pack'

export const ENGINE_PROBE_STEPS = [
  'platform',
  'driver',
  'cuda',
  'cudnn',
  'pack',
  'benchmark',
  'ready',
] as const

export type EngineProbeStep = (typeof ENGINE_PROBE_STEPS)[number]

export const CUDA_REASONS = {
  unavailable: 'Not available on this computer',
  noGpu: 'No NVIDIA GPU',
  noCuda: 'CUDA 12 not found',
  noCudnn: 'cuDNN 9 not found',
  noPack: 'GPU pack not installed (Download)',
  benchmarkFailed: 'GPU benchmark failed',
} as const

export const ENGINE_DEVICE_OPTION_LABEL = 'GPU (CUDA)'

export const ENGINE_PACK_UNAVAILABLE_NOTE = 'Only available on Linux x64'

/**
 * One run of the ordered CUDA readiness chain.
 * `reason` is the stage reason, `optionReason` the shorter device row text.
 */
export interface EngineDeviceProbe {
  supported: boolean
  available: boolean
  ready: boolean
  step: EngineProbeStep
  reason: string | null
  optionReason: string | null
  label: string
  needsPack: boolean
  benchmarkMs: number | null
  checkedAt: string | null
}

export interface EnginePackView {
  id: string
  name: string
  version: string
  provider: EnginePackProvider
  platforms: EnginePackPlatform[]
  license: ModelLicense
  state: ModelInstallState
  bytesOnDisk: number
  totalBytes: number
  error: string | null
  errorKind: ModelErrorKind | null
  description: string | null
  docsUrl: string | null
}

export interface EnginePacksResponse {
  platform: string
  supported: boolean
  probe: EngineDeviceProbe
  packs: EnginePackView[]
}

export interface EngineDeviceOption {
  label: string
  isDisabled: boolean
  reason: string | null
  needsPack: boolean
}

/**
 * Maps a probe result to the GPU row in Settings > Engine.
 */
export function engineDeviceOption(probe: EngineDeviceProbe): EngineDeviceOption {
  if (probe.ready) {
    return { label: ENGINE_DEVICE_OPTION_LABEL, isDisabled: false, reason: null, needsPack: false }
  }

  if (!probe.supported || probe.step === 'driver') {
    return {
      label: ENGINE_DEVICE_OPTION_LABEL,
      isDisabled: true,
      reason: CUDA_REASONS.unavailable,
      needsPack: false,
    }
  }

  return {
    label: ENGINE_DEVICE_OPTION_LABEL,
    isDisabled: true,
    reason: probe.reason ?? CUDA_REASONS.unavailable,
    needsPack: probe.needsPack,
  }
}
