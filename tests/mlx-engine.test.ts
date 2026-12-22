import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import {
  MLX_ENGINE_STATES,
  MLX_MODEL_STATES,
  type MlxInstalledModel,
} from '@/core/mlx/installed-model'
import { estimateMlxMemoryBytes } from '@/core/mlx/memory'
import { isEnlargedSize, modelPresetOf } from '@/core/mlx/model-options'
import { IMAGE_PRESETS } from '@/core/mlx/model-presets'
import {
  type MlxVariant,
  mlxVariantIdOf,
  parseVariantId,
  variantSettings,
  variantSize,
} from '@/core/mlx/model-variant'
import { isMlxDuration } from '@/core/mlx/sizes'
import { upaiModelOf } from '@/core/mlx/upai-model'
import { type MlxSize, type MlxUserPreset, userPresetIssue } from '@/core/mlx/user-preset'
import { presetIdFor } from '@/core/presets/custom'
import { CUSTOM_ERROR_RULES } from '@/core/presets/custom/errors'
import { UpaiModelSchema } from '@/core/protocol/upai'
import { friendlyError } from '@/core/provider-errors'
import { canStopLocalImage } from '@/core/submit-state'
import { modelFilePath } from '@/server/mlx/installed-models'
import { mlxStatus } from '@/server/mlx/service'
import { mlxSystemEndpoint, withMlxEndpoint } from '@/server/mlx/system-endpoint'
import { startMlxServer } from '@/server/mlx/upai-server'
import { stepPercent } from '@/server/mlx/worker'

const MODEL: MlxInstalledModel = {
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
  installedAt: '2026-12-22T00:00:00.000Z',
}

const PLAIN: MlxVariant = { model: MODEL, preset: null }

const WIDE: MlxUserPreset = {
  id: 'wide',
  name: 'Wide banner',
  size: { width: 1920, height: 640 },
  steps: 8,
  guidance: null,
}

const GB = 1_000_000_000

function variantFor(base: string): MlxVariant {
  const kind = modelPresetOf(base)?.kind ?? 'image'

  return { model: { ...MODEL, base, kind }, preset: null }
}

function tiersOf(base: string): string[] {
  return upaiModelOf(variantFor(base)).capabilities.resolutions
}

/** Every size the picker offers for a model. */
function sizesOf(base: string): MlxSize[] {
  const variant = variantFor(base)
  const { resolutions, aspect_ratios: aspects } = upaiModelOf(variant).capabilities

  return resolutions.flatMap((resolution) => {
    return aspects.map((aspectRatio) => {
      return variantSize({ variant, resolution, aspectRatio }) ?? { width: 1, height: 1 }
    })
  })
}

function issueOf(patch: Partial<MlxUserPreset>, base = MODEL.base): string | null {
  return userPresetIssue({ ...WIDE, ...patch }, base)
}

/** Keys of the two model tables in the worker, loops included. */
function workerBases(): string[] {
  const text = fs.readFileSync('scripts/mlx/runner_mflux.py', 'utf8')
  const plain = [...text.matchAll(/^ {4}"([a-z0-9-]+\/[a-z0-9.-]+)": \(/gm)]

  const looped = [
    ...text.matchAll(/^for base in \((.+)\):\n {4}MODELS\[f"([^{]+)\{base\}"\]/gm),
  ].flatMap((match) => {
    return [...(match[1] ?? '').matchAll(/"([^"]+)"/g)].map((name) => {
      return `${match[2] ?? ''}${name[1] ?? ''}`
    })
  })

  const single = [...text.matchAll(/^MODELS\["([^"]+)"\]/gm)]

  return [
    ...[...plain, ...single].map((match) => {
      return match[1] ?? ''
    }),
    ...looped,
  ].toSorted()
}

describe('mlx engine', () => {
  it('offers exactly the models the worker can run', () => {
    expect(workerBases()).toEqual(Object.keys(IMAGE_PRESETS).toSorted())
  })

  it('describes a model the picker accepts, under the name the user gave', () => {
    const parsed = UpaiModelSchema.parse(upaiModelOf(PLAIN))

    expect(parsed.name).toBe('My model')
    expect(parsed.capabilities.references.image.max).toBeGreaterThan(0)
  })

  it('offers every model sizes its runtime accepts, never above its documented maximum', () => {
    const bases = [...Object.keys(IMAGE_PRESETS), 'Lightricks/LTX-2.5']

    for (const base of bases) {
      const { capabilities } = UpaiModelSchema.parse(upaiModelOf(variantFor(base)))
      const max = modelPresetOf(base)?.maxPixels ?? 1024 * 1024

      expect(capabilities.resolutions).toContain(capabilities.default_resolution)

      for (const { width, height } of sizesOf(base)) {
        const step = capabilities.fps === 24 ? 64 : 32

        expect([width % step, height % step]).toEqual([0, 0])
        expect(width * height <= max || isEnlargedSize(base, width * height)).toBe(true)
      }
    }
  })

  it('shows real 4K apart from an enlarged one, and none where the model has none', () => {
    expect(tiersOf('black-forest-labs/flux-3-image-klein')).toEqual(['512p', '1K', '2K', '4K'])
    expect(tiersOf('black-forest-labs/FLUX.2-klein-4B').at(-1)).toBe('4K enlarged')
    expect(tiersOf('circlestone-labs/Anima')).toEqual(['512p', '1K', '1.5K'])
    expect(tiersOf('baidu/ERNIE-Image')).toEqual(['512p', '1K'])
  })

  it('makes a user preset its own entry with an exact size and its own steps', () => {
    const variant: MlxVariant = { model: MODEL, preset: WIDE }
    const entry = UpaiModelSchema.parse(upaiModelOf(variant))

    expect(entry.id).toBe('owner-model--wide')
    expect(entry.name).toBe('Wide banner')
    expect(parseVariantId(entry.id)).toEqual({ modelId: 'owner-model', presetId: 'wide' })
    expect(mlxVariantIdOf(presetIdFor(MLX_ENDPOINT_ID, entry.id))).toBe(entry.id)
    expect(entry.capabilities.sizes).toEqual({ '1920×640': { '3:1': '1920x640' } })
    expect(variantSettings(variant)).toEqual({ steps: 8, guidance: null })
    expect(variantSettings(PLAIN)).toEqual({ steps: 4, guidance: null })
  })

  it('refuses preset values the model cannot use', () => {
    expect(issueOf({})).toBeNull()
    expect(issueOf({ size: { width: 1001, height: 640 } })).toContain('multiples of 32')
    expect(issueOf({ guidance: 3 })).toContain('guidance')
    expect(issueOf({ size: { width: 8192, height: 8192 } })).toContain('at most')
    expect(issueOf({ steps: 8 }, 'Lightricks/LTX-2.5')).toContain('fixed')
  })

  it('estimates memory close to what was measured', () => {
    const image = { kind: 'image', weightsBytes: 4.6 * GB, seconds: null } as const
    const video = { kind: 'video', weightsBytes: 30.2 * GB, seconds: 5, isEnlarged: false } as const

    const runs = [
      [{ ...image, width: 1024, height: 1024, isEnlarged: false }, 7.4],
      [{ ...image, width: 2048, height: 2048, isEnlarged: false }, 10],
      [{ ...image, width: 4096, height: 4096, isEnlarged: true }, 12],
      [{ ...video, width: 832, height: 448 }, 20],
      [{ ...video, width: 1280, height: 704 }, 31],
    ] as const

    for (const [shape, measured] of runs) {
      expect(Math.abs(estimateMlxMemoryBytes(shape) / GB / measured - 1)).toBeLessThan(0.1)
    }
  })

  it('takes whole seconds inside the declared range only', () => {
    expect(isMlxDuration(5)).toBe(true)
    expect(isMlxDuration(5.5)).toBe(false)
    expect(isMlxDuration(60)).toBe(false)
  })

  it('keeps repo files inside the model folder', () => {
    expect(() => {
      return modelFilePath('owner-model', '../../secrets.json')
    }).toThrow('unsafe')
  })

  it('stops a local run at any time and leaves other runs alone', () => {
    const local = { presetId: presetIdFor(MLX_ENDPOINT_ID, 'owner-model') }
    const remote = { presetId: presetIdFor('cu-1', 'model') }

    expect(canStopLocalImage({ status: 'saving', input: local })).toBe(true)
    expect(canStopLocalImage({ status: 'completed', input: local })).toBe(false)
    expect(canStopLocalImage({ status: 'saving', input: remote })).toBe(false)
  })
})

describe('mlx run messages', () => {
  it('names a stopped run and an engine error, not ComfyUI', () => {
    const titles = [
      'Job cancelled',
      'MLX: ValueError: too large',
      'MLX: Not enough memory. Needs 9 GB.',
      'node failed',
    ].map((text) => {
      const raw = `upai:job_failed: ${text}`

      return friendlyError({ raw, rules: CUSTOM_ERROR_RULES, httpRules: null }).title
    })

    expect(titles).toEqual([
      'This run was stopped.',
      'The MLX engine failed this run.',
      'Not enough memory for this run.',
      'ComfyUI failed this job.',
    ])
  })

  it('never reports a percent the protocol rejects', () => {
    const steps = [0, 1, 5, 8, 20].map((step) => {
      return stepPercent(step, 8)
    })

    expect(steps).toEqual([0, 0, 50, 88, 100])
  })
})

describe('mlx status', () => {
  it('reports a known state for the engine and every model', async () => {
    const status = await mlxStatus()

    expect(MLX_ENGINE_STATES).toContain(status.engine.state)

    for (const model of status.models) {
      expect(MLX_MODEL_STATES).toContain(model.state)
    }
  })
})

describe('mlx endpoint', () => {
  it('answers only with the token, and is listed only while enabled', async () => {
    await startMlxServer()

    const url = `http://127.0.0.1:${mlxSystemEndpoint.port ?? 0}/upai/api/v1/health`
    const headers = { authorization: `Bearer ${mlxSystemEndpoint.token}` }

    expect((await fetch(url)).status).toBe(401)
    expect((await fetch(url, { headers })).status).toBe(200)

    const fromPage = { ...headers, origin: 'https://evil.example' }

    expect((await fetch(url, { headers: fromPage })).status).toBe(401)
    expect(withMlxEndpoint([])).toEqual([])

    mlxSystemEndpoint.isEnabled = true
    expect(withMlxEndpoint([])).toHaveLength(1)
    mlxSystemEndpoint.isEnabled = false
  })
})
