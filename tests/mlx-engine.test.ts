import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import {
  MLX_ENGINE_STATES,
  MLX_MODEL_STATES,
  type MlxInstalledModel,
} from '@/core/mlx/installed-model'
import { RUNNABLE_BASES } from '@/core/mlx/model-options'
import { isMlxDuration, mlxSize, upaiModelOf } from '@/core/mlx/upai-model'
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
  installedAt: '2026-12-22T00:00:00.000Z',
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
    expect(workerBases()).toEqual([...RUNNABLE_BASES].toSorted())
  })

  it('describes a model the picker accepts, under the name the user gave', () => {
    const parsed = UpaiModelSchema.parse(upaiModelOf(MODEL))

    expect(parsed.name).toBe('My model')
    expect(parsed.capabilities.references.image.max).toBeGreaterThan(0)
  })

  it('offers sizes each runtime accepts, and images up to 4K', () => {
    const steps = { image: 32, video: 64 } as const

    for (const kind of ['image', 'video'] as const) {
      const { capabilities } = UpaiModelSchema.parse(upaiModelOf({ ...MODEL, kind }))

      for (const resolution of capabilities.resolutions) {
        for (const aspectRatio of capabilities.aspect_ratios) {
          const size = mlxSize({ kind, base: MODEL.base, resolution, aspectRatio })

          expect((size?.width ?? 1) % steps[kind]).toBe(0)
          expect((size?.height ?? 1) % steps[kind]).toBe(0)
        }
      }
    }

    const largest = { base: MODEL.base, resolution: '4K', aspectRatio: '1:1' }

    expect(mlxSize({ kind: 'image', ...largest })).toEqual({ width: 4096, height: 4096 })
    expect(mlxSize({ kind: 'video', ...largest })).toBeNull()
  })

  it('stops at 2K for a model that cannot make a real 4K image', () => {
    const base = 'black-forest-labs/flux-3-image-klein'
    const { capabilities } = upaiModelOf({ ...MODEL, base })

    expect(capabilities.resolutions).toEqual(['512p', '1K', '2K'])
    expect(mlxSize({ kind: 'image', base, resolution: '4K', aspectRatio: '1:1' })).toBeNull()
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
    const titles = ['Job cancelled', 'MLX: ValueError: too large', 'node failed'].map((text) => {
      const raw = `upai:job_failed: ${text}`

      return friendlyError({ raw, rules: CUSTOM_ERROR_RULES, httpRules: null }).title
    })

    expect(titles).toEqual([
      'This run was stopped.',
      'The MLX engine failed this run.',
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
