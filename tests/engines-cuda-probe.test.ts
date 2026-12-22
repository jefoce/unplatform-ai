import { beforeEach, describe, expect, it } from 'vitest'

import { ENGINE_PROBE_CACHE_MS } from '@/core/constants'
import { ENGINE_PACKS, ONNXRUNTIME_VERSION } from '@/core/engines/engine-pack'
import { CUDA_REASONS, ENGINE_PROBE_STEPS, engineDeviceOption } from '@/core/engines/engine-types'
import {
  type CudaProbeDeps,
  getCudaProbe,
  invalidateCudaProbeCache,
  probeCudaDevice,
} from '@/server/engines/cuda-probe'

interface DepOptions {
  platform?: string
  arch?: string
  driver?: boolean
  cuda?: boolean
  cudnn?: boolean
  pack?: boolean
  benchmark?: number | Error
  now?: Date
}

function makeDeps(options: DepOptions = {}) {
  const calls: string[] = []

  const depends: CudaProbeDeps = {
    platform: options.platform ?? 'linux',
    arch: options.arch ?? 'x64',
    hasNvidiaDriver: async () => {
      calls.push('driver')

      return options.driver ?? true
    },
    hasCuda12: async () => {
      calls.push('cuda')

      return options.cuda ?? true
    },
    hasCudnn9: async () => {
      calls.push('cudnn')

      return options.cudnn ?? true
    },
    isPackInstalled: async () => {
      calls.push('pack')

      return options.pack ?? true
    },
    runBenchmark: async () => {
      calls.push('benchmark')

      if (options.benchmark instanceof Error) {
        throw options.benchmark
      }

      return options.benchmark ?? 12.5
    },
    now: () => {
      return options.now ?? new Date('2026-01-02T03:04:05.000Z')
    },
  }

  return { calls, depends }
}

beforeEach(() => {
  invalidateCudaProbeCache()
})

describe('CUDA device probe chain', () => {
  it('reports unsupported platforms without probing', async () => {
    expect(ENGINE_PROBE_STEPS).toEqual([
      'platform',
      'driver',
      'cuda',
      'cudnn',
      'pack',
      'benchmark',
      'ready',
    ])

    const { calls, depends } = makeDeps({ platform: 'darwin', arch: 'arm64' })
    const result = await probeCudaDevice(depends)

    expect(result).toMatchObject({
      supported: false,
      available: false,
      ready: false,
      step: 'platform',
      reason: 'Not available on this computer',
      optionReason: 'Not available on this computer',
      benchmarkMs: null,
      checkedAt: null,
    })

    expect(calls).toEqual([])
  })

  it.each([
    { platform: 'win32', arch: 'x64' },
    { platform: 'linux', arch: 'arm64' },
  ])('reports $platform $arch as unsupported without probing', async ({ platform, arch }) => {
    const { calls, depends } = makeDeps({ platform, arch })
    const result = await probeCudaDevice(depends)

    expect(result).toMatchObject({
      supported: false,
      available: false,
      ready: false,
      step: 'platform',
      reason: 'Not available on this computer',
      benchmarkMs: null,
      checkedAt: null,
    })

    expect(calls).toEqual([])
  })

  it('stops at the driver step with No NVIDIA GPU', async () => {
    const { calls, depends } = makeDeps({ driver: false })
    const result = await probeCudaDevice(depends)

    expect(result).toMatchObject({
      supported: true,
      available: false,
      ready: false,
      step: 'driver',
      reason: 'No NVIDIA GPU',
      optionReason: 'Not available on this computer',
      needsPack: false,
      benchmarkMs: null,
      checkedAt: '2026-01-02T03:04:05.000Z',
    })

    expect(calls).toEqual(['driver'])
    expect(engineDeviceOption(result).reason).toBe('Not available on this computer')
  })

  it('stops at the CUDA 12 step', async () => {
    const { calls, depends } = makeDeps({ cuda: false })
    const result = await probeCudaDevice(depends)

    expect(result).toMatchObject({
      available: true,
      ready: false,
      step: 'cuda',
      reason: 'CUDA 12 not found',
      optionReason: CUDA_REASONS.noCuda,
    })

    expect(calls).toEqual(['driver', 'cuda'])
  })

  it('stops at the cuDNN 9 step', async () => {
    const { calls, depends } = makeDeps({ cudnn: false })
    const result = await probeCudaDevice(depends)

    expect(result).toMatchObject({
      ready: false,
      step: 'cudnn',
      reason: 'cuDNN 9 not found',
      optionReason: CUDA_REASONS.noCudnn,
    })

    expect(calls).toEqual(['driver', 'cuda', 'cudnn'])
  })
})

describe('CUDA device probe readiness', () => {
  it('stops at the pack step and asks for the download', async () => {
    const { calls, depends } = makeDeps({ pack: false })
    const result = await probeCudaDevice(depends)

    expect(result).toMatchObject({
      ready: false,
      step: 'pack',
      reason: 'GPU pack not installed (Download)',
      optionReason: CUDA_REASONS.noPack,
      needsPack: true,
    })

    expect(calls).toEqual(['driver', 'cuda', 'cudnn', 'pack'])
  })

  it('fails at the benchmark step when CUDA cannot run', async () => {
    const { calls, depends } = makeDeps({ benchmark: new Error('cuda init failed') })
    const result = await probeCudaDevice(depends)

    expect(result).toMatchObject({
      ready: false,
      step: 'benchmark',
      reason: 'GPU benchmark failed',
      optionReason: CUDA_REASONS.benchmarkFailed,
      needsPack: false,
      benchmarkMs: null,
    })

    expect(calls).toEqual(['driver', 'cuda', 'cudnn', 'pack', 'benchmark'])
  })

  it('is ready after the full chain passes', async () => {
    const { calls, depends } = makeDeps({ benchmark: 7.5 })
    const result = await probeCudaDevice(depends)

    expect(result).toEqual({
      supported: true,
      available: true,
      ready: true,
      step: 'ready',
      reason: null,
      optionReason: null,
      label: 'GPU (CUDA)',
      needsPack: false,
      benchmarkMs: 7.5,
      checkedAt: '2026-01-02T03:04:05.000Z',
    })

    expect(calls).toEqual(['driver', 'cuda', 'cudnn', 'pack', 'benchmark'])
    expect(engineDeviceOption(result).isDisabled).toBe(false)
  })

  it('uses the shipped runtime version for the pack check', () => {
    expect(ENGINE_PACKS[0]?.version).toBe(ONNXRUNTIME_VERSION)
  })
})

describe('CUDA probe cache', () => {
  it('reuses a result for the cache window and refreshes after it or on invalidation', async () => {
    const { calls, depends } = makeDeps({ benchmark: 5 })
    let now = 1_000

    const first = await getCudaProbe({
      deps: depends,
      clock: () => {
        return now
      },
    })

    const second = await getCudaProbe({
      deps: depends,
      clock: () => {
        return now
      },
    })

    expect(first.ready).toBe(true)
    expect(second.ready).toBe(true)

    expect(
      calls.filter((name) => {
        return name === 'benchmark'
      }),
    ).toHaveLength(1)

    now += ENGINE_PROBE_CACHE_MS - 1

    await getCudaProbe({
      deps: depends,
      clock: () => {
        return now
      },
    })

    expect(
      calls.filter((name) => {
        return name === 'benchmark'
      }),
    ).toHaveLength(1)

    now += 1

    await getCudaProbe({
      deps: depends,
      clock: () => {
        return now
      },
    })

    expect(
      calls.filter((name) => {
        return name === 'benchmark'
      }),
    ).toHaveLength(2)

    invalidateCudaProbeCache()

    await getCudaProbe({
      deps: depends,
      clock: () => {
        return now
      },
    })

    expect(
      calls.filter((name) => {
        return name === 'benchmark'
      }),
    ).toHaveLength(3)
  })
})
