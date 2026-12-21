import { pathToFileURL } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CUDA_REASONS, type EngineDeviceProbe } from '@/core/engines/engine-types'
import { engineSpawnEnv } from '@/server/tools/onnx/engine-env'
import { onnxModuleSpecifier } from '@/server/tools/onnx/onnx-module.mjs'

const BASE: NodeJS.ProcessEnv = { NODE_ENV: 'test' }

function probe(overrides: Partial<EngineDeviceProbe> = {}): EngineDeviceProbe {
  return {
    supported: true,
    available: true,
    ready: true,
    step: 'ready',
    reason: null,
    optionReason: null,
    label: 'GPU (CUDA)',
    needsPack: false,
    benchmarkMs: 5,
    checkedAt: '2026-01-02T03:04:05.000Z',
    ...overrides,
  }
}

function notReadyProbe(): EngineDeviceProbe {
  return probe({
    ready: false,
    step: 'pack',
    reason: CUDA_REASONS.noPack,
    optionReason: CUDA_REASONS.noPack,
    needsPack: true,
  })
}

describe('engine spawn environment', () => {
  it('keeps darwin devices and does not probe', async () => {
    let probed = 0

    const probeFn = async () => {
      probed += 1

      return probe()
    }

    const auto = await engineSpawnEnv({
      base: BASE,
      platform: 'darwin',
      arch: 'arm64',
      setting: { device: 'auto' },
      probe: probeFn,
    })

    expect(auto.UNPLATFORM_ENGINE_DEVICE).toBeUndefined()
    expect(auto.ORT_DISABLE_TELEMETRY).toBe('1')

    const coreml = await engineSpawnEnv({
      base: BASE,
      platform: 'darwin',
      arch: 'arm64',
      setting: { device: 'coreml' },
      probe: probeFn,
    })

    expect(coreml.UNPLATFORM_ENGINE_DEVICE).toBe(JSON.stringify({ device: 'coreml' }))
    expect(probed).toBe(0)
  })
})

describe('engine spawn environment on Linux', () => {
  it('uses CUDA and the overlay module on Linux x64 when the probe is ready', async () => {
    const runtimeCalls: string[] = []

    const env = await engineSpawnEnv({
      base: BASE,
      platform: 'linux',
      arch: 'x64',
      setting: { device: 'auto' },
      probe: async () => {
        return probe({ benchmarkMs: 9 })
      },
      ensureRuntime: async (candidate) => {
        runtimeCalls.push(candidate.id)

        return { root: '/tmp/overlay', indexJs: '/tmp/overlay/dist/index.js' }
      },
    })

    expect(env.UNPLATFORM_ENGINE_DEVICE).toBe(JSON.stringify({ device: 'cuda' }))
    expect(env.UNPLATFORM_ORT_MODULE).toBe(pathToFileURL('/tmp/overlay/dist/index.js').href)
    expect(env.ORT_DISABLE_TELEMETRY).toBe('1')
    expect(runtimeCalls).toEqual(['onnxruntime-cuda'])
  })

  it('keeps the device id for an explicit CUDA setting', async () => {
    const env = await engineSpawnEnv({
      base: BASE,
      platform: 'linux',
      arch: 'x64',
      setting: { device: 'cuda', deviceId: 1 },
      probe: async () => {
        return probe()
      },
      ensureRuntime: async () => {
        return { root: '/tmp/overlay', indexJs: '/tmp/overlay/dist/index.js' }
      },
    })

    expect(env.UNPLATFORM_ENGINE_DEVICE).toBe(JSON.stringify({ device: 'cuda', deviceId: 1 }))
  })
})

describe('engine spawn environment failures', () => {
  it('fails an explicit CUDA setting with the probe reason', async () => {
    const runtimeCalls: string[] = []

    await expect(
      engineSpawnEnv({
        base: BASE,
        platform: 'linux',
        arch: 'x64',
        setting: { device: 'cuda' },
        probe: async () => {
          return notReadyProbe()
        },
        ensureRuntime: async () => {
          runtimeCalls.push('called')

          return { root: '/tmp/overlay', indexJs: '/tmp/overlay/dist/index.js' }
        },
      }),
    ).rejects.toThrow('GPU pack not installed (Download)')

    expect(runtimeCalls).toEqual([])
  })

  it('leaves Auto on the CPU when the probe is not ready', async () => {
    const runtimeCalls: string[] = []

    const env = await engineSpawnEnv({
      base: BASE,
      platform: 'linux',
      arch: 'x64',
      setting: { device: 'auto' },
      probe: async () => {
        return notReadyProbe()
      },
      ensureRuntime: async () => {
        runtimeCalls.push('called')

        return { root: '/tmp/overlay', indexJs: '/tmp/overlay/dist/index.js' }
      },
    })

    expect(env.UNPLATFORM_ENGINE_DEVICE).toBeUndefined()
    expect(env.UNPLATFORM_ORT_MODULE).toBeUndefined()
    expect(env.ORT_DISABLE_TELEMETRY).toBe('1')
    expect(runtimeCalls).toEqual([])
  })

  it('does not probe for an explicit CPU device', async () => {
    let probed = 0

    const env = await engineSpawnEnv({
      base: BASE,
      platform: 'linux',
      arch: 'x64',
      setting: { device: 'cpu' },
      probe: async () => {
        probed += 1

        return probe()
      },
    })

    expect(env.UNPLATFORM_ENGINE_DEVICE).toBe(JSON.stringify({ device: 'cpu' }))
    expect(probed).toBe(0)
  })
})

describe('worker onnx module selection', () => {
  it('defaults to the package and honors the overlay override', () => {
    expect(onnxModuleSpecifier()).toBe('onnxruntime-node')
    expect(onnxModuleSpecifier({ UNPLATFORM_ORT_MODULE: '' })).toBe('onnxruntime-node')

    expect(
      onnxModuleSpecifier({ UNPLATFORM_ORT_MODULE: 'file:///tmp/overlay/dist/index.js' }),
    ).toBe('file:///tmp/overlay/dist/index.js')
  })
})
