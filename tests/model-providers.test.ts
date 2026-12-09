import os from 'node:os'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import {
  defaultIntraOpThreads,
  executionProvidersFor,
  intraOpThreadsFor,
} from '@/server/tools/onnx/execution-providers.mjs'
import { MODEL_PROVIDERS, MODEL_THREADS } from '@/server/tools/onnx/model-providers.generated.mjs'

const CPU_DARWIN = [
  'birefnet-lite',
  'ddcolor-tiny',
  'rife-4',
  'sam2-base',
  'sam2-tiny',
  'yunet',
] as const

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('model providers', () => {
  it('matches the built-in model manifest', () => {
    const fromManifest = Object.fromEntries(
      BUILTIN_MODELS.filter((model) => {
        return model.providers !== undefined
      }).map((model) => {
        return [model.id, model.providers]
      }),
    )

    expect(MODEL_PROVIDERS).toEqual(fromManifest)
  })

  it('keeps the measured cpu darwin models on the cpu half', () => {
    for (const id of CPU_DARWIN) {
      expect(MODEL_PROVIDERS[id]?.darwin).toEqual({ provider: 'cpu' })
    }
  })

  it('matches the manifest thread counts', () => {
    const fromManifest: Record<string, number> = {}

    for (const model of BUILTIN_MODELS) {
      if ('intraOpNumThreads' in model && typeof model.intraOpNumThreads === 'number') {
        fromManifest[model.id] = model.intraOpNumThreads
      }
    }

    expect(MODEL_THREADS).toEqual(fromManifest)
  })
})

describe('executionProvidersFor', () => {
  it('caps the default at four threads', () => {
    const half = Math.max(1, Math.floor(os.availableParallelism() / 2))

    expect(defaultIntraOpThreads()).toBe(Math.min(half, 4))
    expect(intraOpThreadsFor('/models/u2net/model.onnx')).toBe(defaultIntraOpThreads())
  })

  it('uses the manifest table on auto', () => {
    const providers = executionProvidersFor('/models/u2net/model.onnx', { device: 'auto' })

    if (process.platform === 'darwin') {
      expect(providers).toEqual([])

      return
    }

    expect(providers).toEqual(process.platform === 'win32' ? [{ name: 'dml' }, 'cpu'] : [])
  })

  it('moves a long video job to the per-job provider', () => {
    if (process.platform !== 'darwin') {
      return
    }

    expect(
      executionProvidersFor('/models/u2net/model.onnx', { device: 'auto' }, { frameCount: 1 }),
    ).toEqual([])

    expect(
      executionProvidersFor('/models/u2net/model.onnx', { device: 'auto' }, { frameCount: 100 }),
    ).toEqual([{ name: 'coreml' }, 'cpu'])
  })

  it('builds the MLProgram cache for a measured model', () => {
    if (process.platform !== 'darwin') {
      return
    }

    const [provider] = executionProvidersFor('/models/upscale-quality/model.onnx', {
      device: 'auto',
    })

    expect(provider).toMatchObject({ name: 'coreml', coreMlFlags: 0x012 })
  })

  it('lets a manual cpu override the manifest', () => {
    expect(executionProvidersFor('/models/realesr-x4v3/model.onnx', { device: 'cpu' })).toEqual([])
  })

  it('reads the manual device from the engine environment', () => {
    vi.stubEnv('UNPLATFORM_ENGINE_DEVICE', JSON.stringify({ device: 'cpu' }))

    expect(executionProvidersFor('/models/realesr-x4v3/model.onnx')).toEqual([])
  })

  it('lets a manual coreml override a model with no darwin entry', () => {
    if (process.platform !== 'darwin') {
      return
    }

    expect(executionProvidersFor('/models/migan-512/model.onnx', { device: 'coreml' })).toEqual([
      { name: 'coreml' },
      'cpu',
    ])
  })
})

describe('video provider crossover', () => {
  const BENCH = [
    { model: 'u2net', cpuMean: 145, coremlMean: 69, coremlCreate: 5690, below: 74, above: 75 },
    {
      model: 'isnet-general-use',
      cpuMean: 365,
      coremlMean: 169,
      coremlCreate: 5764,
      below: 29,
      above: 30,
    },
  ] as const

  for (const bench of BENCH) {
    it(`switches ${bench.model} to CoreML above the measured break-even frame`, () => {
      if (process.platform !== 'darwin') {
        return
      }

      const delta = bench.cpuMean - bench.coremlMean

      expect(Math.floor(bench.coremlCreate / delta)).toBe(bench.below)

      const at = (frameCount: number) => {
        return executionProvidersFor(
          `/models/${bench.model}/model.onnx`,
          { device: 'auto' },
          { frameCount },
        )
      }

      expect(at(bench.below)).toEqual([])
      expect(at(bench.above)).toEqual([{ name: 'coreml' }, 'cpu'])
    })
  }
})
