import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import {
  MLX_ENGINE_STATES,
  MLX_MODEL_STATES,
  type MlxInstalledModel,
} from '@/core/mlx/installed-model'
import { RUNNABLE_BASES } from '@/core/mlx/model-options'
import { mlxImageSize, upaiModelOf } from '@/core/mlx/upai-model'
import { presetIdFor } from '@/core/presets/custom'
import { UpaiModelSchema } from '@/core/protocol/upai'
import { canStopLocalImage } from '@/core/submit-state'
import { modelFilePath } from '@/server/mlx/installed-models'
import { mlxStatus } from '@/server/mlx/service'
import { mlxSystemEndpoint, withMlxEndpoint } from '@/server/mlx/system-endpoint'
import { startMlxServer } from '@/server/mlx/upai-server'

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
  const text = fs.readFileSync('scripts/mlx/worker.py', 'utf8')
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

  it('offers sizes in steps of 32 only', () => {
    const { capabilities } = upaiModelOf(MODEL)

    for (const resolution of capabilities.resolutions) {
      for (const aspect of capabilities.aspect_ratios) {
        const size = mlxImageSize(resolution, aspect)

        expect((size?.width ?? 1) % 32).toBe(0)
        expect((size?.height ?? 1) % 32).toBe(0)
      }
    }

    expect(mlxImageSize('8K', '1:1')).toBeNull()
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
