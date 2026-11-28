import os from 'node:os'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import {
  defaultIntraOpThreads,
  executionProvidersFor,
  intraOpThreadsFor,
} from '@/server/tools/onnx/execution-providers.mjs'
import { MODEL_PROVIDERS, MODEL_THREADS } from '@/server/tools/onnx/model-providers.generated.mjs'

const UNMEASURED_DARWIN = ['birefnet-lite', 'isnet-general-use', 'u2net'] as const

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

  it('keeps unmeasured darwin models on cpu', () => {
    for (const id of UNMEASURED_DARWIN) {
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
  it('defaults to half the logical cpus', () => {
    expect(defaultIntraOpThreads()).toBe(Math.max(1, Math.floor(os.availableParallelism() / 2)))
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

    expect(executionProvidersFor('/models/realesr-x4v3/model.onnx', { device: 'coreml' })).toEqual([
      { name: 'coreml' },
      'cpu',
    ])
  })
})
