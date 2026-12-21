import 'server-only'

import { isNil } from 'lodash-es'

import { ENGINE_PROBE_CACHE_MS } from '@/core/constants'
import { enginePlatformKey, findEnginePack, ONNXRUNTIME_VERSION } from '@/core/engines/engine-pack'
import {
  CUDA_REASONS,
  ENGINE_DEVICE_OPTION_LABEL,
  type EngineDeviceProbe,
  type EngineProbeStep,
} from '@/core/engines/engine-types'

import { globalState } from '../global-state'
import { detectCuda12, detectCudnn9, detectNvidiaDriver } from './cuda-detect'
import { runDeviceBenchmark } from './device-benchmark'
import { isEnginePackInstalled } from './packs'

const CUDA_PACK_ID = 'onnxruntime-cuda'

export interface CudaProbeDeps {
  platform: string
  arch: string
  hasNvidiaDriver: () => Promise<boolean>
  hasCuda12: () => Promise<boolean>
  hasCudnn9: () => Promise<boolean>
  isPackInstalled: () => Promise<boolean>
  runBenchmark: () => Promise<number>
  now: () => Date
}

interface ProbeCache {
  at: number
  value: EngineDeviceProbe
}

interface ProbeCacheState {
  entry: ProbeCache | null
}

const cache = globalState<ProbeCacheState>('engineCudaProbeCache', () => {
  return { entry: null }
})

/**
 * Runs the ordered CUDA readiness chain with the given or default probes.
 * Non linux-x64 returns unsupported without touching any dependency.
 */
export async function probeCudaDevice(
  params: Partial<CudaProbeDeps> = {},
): Promise<EngineDeviceProbe> {
  const deps = resolveDeps(params)

  if (enginePlatformKey(deps.platform, deps.arch) !== 'linux-x64') {
    return unsupportedProbe()
  }

  if (!(await deps.hasNvidiaDriver())) {
    return failedProbe({
      deps,
      step: 'driver',
      reason: CUDA_REASONS.noGpu,
      optionReason: CUDA_REASONS.unavailable,
      available: false,
    })
  }

  if (!(await deps.hasCuda12())) {
    return failedProbe({
      deps,
      step: 'cuda',
      reason: CUDA_REASONS.noCuda,
      optionReason: CUDA_REASONS.noCuda,
      available: true,
    })
  }

  if (!(await deps.hasCudnn9())) {
    return failedProbe({
      deps,
      step: 'cudnn',
      reason: CUDA_REASONS.noCudnn,
      optionReason: CUDA_REASONS.noCudnn,
      available: true,
    })
  }

  if (!(await deps.isPackInstalled())) {
    return failedProbe({
      deps,
      step: 'pack',
      reason: CUDA_REASONS.noPack,
      optionReason: CUDA_REASONS.noPack,
      available: true,
      needsPack: true,
    })
  }

  try {
    const benchmarkMs = await deps.runBenchmark()

    return {
      supported: true,
      available: true,
      ready: true,
      step: 'ready',
      reason: null,
      optionReason: null,
      label: ENGINE_DEVICE_OPTION_LABEL,
      needsPack: false,
      benchmarkMs,
      checkedAt: deps.now().toISOString(),
    }
  } catch {
    return failedProbe({
      deps,
      step: 'benchmark',
      reason: CUDA_REASONS.benchmarkFailed,
      optionReason: CUDA_REASONS.benchmarkFailed,
      available: true,
    })
  }
}

interface GetCudaProbeParams {
  deps?: Partial<CudaProbeDeps>
  clock?: () => number
}

/**
 * Cached probe for routes and engine starts. Install and delete clear it.
 */
export async function getCudaProbe(params: GetCudaProbeParams = {}): Promise<EngineDeviceProbe> {
  const clock = params.clock ?? Date.now
  const cached = cache.entry

  if (!isNil(cached) && clock() - cached.at < ENGINE_PROBE_CACHE_MS) {
    return cached.value
  }

  const value = await probeCudaDevice(params.deps)

  cache.entry = { at: clock(), value }

  return value
}

export function invalidateCudaProbeCache(): void {
  cache.entry = null
}

interface FailedProbeParams {
  deps: CudaProbeDeps
  step: EngineProbeStep
  reason: string
  optionReason: string
  available: boolean
  needsPack?: boolean
}

function failedProbe(params: FailedProbeParams): EngineDeviceProbe {
  const { deps, step, reason, optionReason } = params

  return {
    supported: true,
    available: params.available,
    ready: false,
    step,
    reason,
    optionReason,
    label: ENGINE_DEVICE_OPTION_LABEL,
    needsPack: params.needsPack ?? false,
    benchmarkMs: null,
    checkedAt: deps.now().toISOString(),
  }
}

function unsupportedProbe(): EngineDeviceProbe {
  return {
    supported: false,
    available: false,
    ready: false,
    step: 'platform',
    reason: CUDA_REASONS.unavailable,
    optionReason: CUDA_REASONS.unavailable,
    label: ENGINE_DEVICE_OPTION_LABEL,
    needsPack: false,
    benchmarkMs: null,
    checkedAt: null,
  }
}

function resolveDeps(params: Partial<CudaProbeDeps>): CudaProbeDeps {
  return {
    platform: params.platform ?? process.platform,
    arch: params.arch ?? process.arch,
    hasNvidiaDriver: params.hasNvidiaDriver ?? detectNvidiaDriver,
    hasCuda12: params.hasCuda12 ?? detectCuda12,
    hasCudnn9: params.hasCudnn9 ?? detectCudnn9,
    isPackInstalled: params.isPackInstalled ?? defaultPackInstalled,
    runBenchmark: params.runBenchmark ?? defaultRunBenchmark,
    now: params.now ?? defaultNow,
  }
}

async function defaultPackInstalled(): Promise<boolean> {
  const pack = findEnginePack(CUDA_PACK_ID)

  if (isNil(pack) || pack.version !== ONNXRUNTIME_VERSION) {
    return false
  }

  return isEnginePackInstalled(pack)
}

async function defaultRunBenchmark(): Promise<number> {
  return runDeviceBenchmark()
}

function defaultNow(): Date {
  return new Date()
}
