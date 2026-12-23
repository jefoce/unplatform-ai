import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { MLX_ENGINE_STATES, MLX_MODEL_STATES } from '@/core/mlx/installed-model'
import { isEnlargedSize, modelPresetOf } from '@/core/mlx/model-options'
import { IMAGE_PRESETS } from '@/core/mlx/model-presets'
import { modelSize } from '@/core/mlx/model-variant'
import { isMlxDuration } from '@/core/mlx/sizes'
import { upaiModelOf } from '@/core/mlx/upai-model'
import type { MlxSize } from '@/core/mlx/user-preset'
import { presetIdFor } from '@/core/presets/custom'
import { MLX_ERROR_RULES } from '@/core/presets/custom/errors-mlx'
import { UpaiModelSchema } from '@/core/protocol/upai'
import { friendlyError } from '@/core/provider-errors'
import { canStopLocalImage } from '@/core/submit-state'
import { modelFilePath } from '@/server/mlx/installed-models'
import { mlxStatus } from '@/server/mlx/service'
import { mlxSystemEndpoint, withMlxEndpoint } from '@/server/mlx/system-endpoint'
import { startMlxServer } from '@/server/mlx/upai-server'
import { stepPercent } from '@/server/mlx/worker'

import { MLX_MODEL as MODEL, mlxModelFor as modelFor } from './helpers/mlx-model'
import { required } from './helpers/required'

function tiersOf(base: string): string[] {
  return upaiModelOf(modelFor(base)).capabilities.resolutions
}

/** Every size the picker offers for a model. */
function sizesOf(base: string): MlxSize[] {
  const model = modelFor(base)
  const { resolutions, aspect_ratios: aspects } = upaiModelOf(model).capabilities

  return resolutions.flatMap((resolution) => {
    return aspects.map((aspectRatio) => {
      return modelSize({ model, resolution, aspectRatio }) ?? { width: 1, height: 1 }
    })
  })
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

const LTX = required(modelPresetOf('lightricks/ltx-2.5')?.video, 'video')
const H3 = required(modelPresetOf('minimaxai/minimax-h3')?.video, 'video')

describe('mlx engine', () => {
  it('offers exactly the models the worker can run', () => {
    expect(workerBases()).toEqual(Object.keys(IMAGE_PRESETS).toSorted())
  })

  it('describes a model the picker accepts, under the name the user gave', () => {
    const parsed = UpaiModelSchema.parse(upaiModelOf(MODEL))

    expect(parsed.name).toBe('My model')
    expect(parsed.capabilities.references.image.max).toBeGreaterThan(0)
  })

  it('offers every model sizes its runtime accepts, never above its documented maximum', () => {
    const bases = [...Object.keys(IMAGE_PRESETS), 'Lightricks/LTX-2.5']

    for (const base of bases) {
      const { capabilities } = UpaiModelSchema.parse(upaiModelOf(modelFor(base)))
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

  it('takes whole seconds inside the declared range only', () => {
    expect(isMlxDuration(LTX, 5)).toBe(true)
    expect(isMlxDuration(LTX, 5.5)).toBe(false)
    expect(isMlxDuration(LTX, 60)).toBe(false)
    expect(isMlxDuration(H3, 3)).toBe(false)
    expect(isMlxDuration(H3, 14)).toBe(true)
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

      return friendlyError({ raw, rules: MLX_ERROR_RULES, httpRules: null }).title
    })

    expect(titles).toEqual([
      'This run was cancelled.',
      'The MLX engine failed this run.',
      'Not enough memory for this run.',
      'The MLX engine failed this run.',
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
