import {
  CUDA_REASONS,
  type EngineDeviceProbe,
  type EnginePacksResponse,
  type EnginePackView,
} from '@/core/engines/engine-types'
import type { SystemCapabilities } from '@/core/types'

function readyProbe(overrides: Partial<EngineDeviceProbe> = {}): EngineDeviceProbe {
  return {
    supported: true,
    available: true,
    ready: true,
    step: 'ready',
    reason: null,
    optionReason: null,
    label: 'GPU (CUDA)',
    needsPack: false,
    benchmarkMs: 12,
    checkedAt: '2026-01-02T03:04:05.000Z',
    ...overrides,
  }
}

export function driverMissingProbe(): EngineDeviceProbe {
  return readyProbe({
    available: false,
    ready: false,
    step: 'driver',
    reason: CUDA_REASONS.noGpu,
    optionReason: CUDA_REASONS.unavailable,
    benchmarkMs: null,
  })
}

export function packMissingProbe(): EngineDeviceProbe {
  return readyProbe({
    ready: false,
    step: 'pack',
    reason: CUDA_REASONS.noPack,
    optionReason: CUDA_REASONS.noPack,
    needsPack: true,
    benchmarkMs: null,
  })
}

export function makePack(overrides: Partial<EnginePackView> = {}): EnginePackView {
  return {
    id: 'onnxruntime-cuda',
    name: 'NVIDIA CUDA runtime',
    version: '1.31.1',
    provider: 'cuda',
    platforms: ['linux-x64'],
    license: { id: 'MIT', url: 'https://spdx.org/licenses/MIT.html' },
    state: 'absent',
    bytesOnDisk: 0,
    totalBytes: 450_233_079,
    error: null,
    errorKind: null,
    description: null,
    docsUrl: null,
    ...overrides,
  }
}

export function makeResponse(params: Partial<EnginePacksResponse> = {}): EnginePacksResponse {
  return {
    platform: 'linux-x64',
    supported: true,
    probe: readyProbe(),
    packs: [makePack()],
    ...params,
  }
}

export function makeCapabilities(platform: string): SystemCapabilities {
  return { chooseFiles: false, chooseFolder: false, platform, mockTools: false }
}
