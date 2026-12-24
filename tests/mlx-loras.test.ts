import { isNil } from 'lodash-es'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fitsCivitaiBase, parseCivitaiLink } from '@/core/mlx/civitai'
import { LORA_REVISION } from '@/core/mlx/installed-model'
import { linkOfLora } from '@/core/mlx/lora-recipes'
import { firstSettingsOf, modelPresetOf } from '@/core/mlx/model-options'
import { IMAGE_PRESETS, VIDEO_PRESETS } from '@/core/mlx/model-presets'
import { runSigmasOf } from '@/core/mlx/model-variant'
import { POPULAR_LORAS } from '@/core/mlx/popular-loras'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { checkMlxLora } from '@/server/mlx/check-lora'
import { assertCivitaiAccess } from '@/server/mlx/civitai'

import { MLX_MODEL } from './helpers/mlx-model'

const SPEED_LORAS = POPULAR_LORAS.filter((lora) => {
  return lora.group === 'speed'
})

const ANIMA = 'circlestone-labs/anima'
const BUCKET = `https://civitai-delivery-worker-prod.${'a'.repeat(32)}.r2.cloudflarestorage.com/x`

vi.mock('@/server/secrets', () => {
  return {
    getSecret: () => {
      return 'civitai_test_key_1'
    },
  }
})

function version(id: number, baseModel: string) {
  return {
    id,
    name: `v${id}`,
    baseModel,
    trainedWords: ['anime style, '],
    files: [
      {
        id: id * 10,
        name: 'a.safetensors',
        sizeKB: 1.5,
        type: 'Model',
        hashes: { SHA256: 'AB' },
      },
      { id: id * 10 + 1, name: 'no-hash.safetensors', sizeKB: 1, type: 'Model', hashes: {} },
      { id: id * 10 + 2, name: 'a.json', sizeKB: 1, type: 'Config', hashes: { SHA256: 'CD' } },
    ],
  }
}

function stubPage(page: object) {
  vi.stubGlobal('fetch', () => {
    return Promise.resolve(Response.json({ id: 5, name: 'Page', type: 'LORA', ...page }))
  })
}

function redirectTo(location: string): Response {
  return new Response(null, { status: 307, headers: { location } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('civitai links', () => {
  it('reads pages, versions and ids', () => {
    const page = 'civitai.com/models/5/some-name'

    expect(parseCivitaiLink(page)).toEqual({ modelId: '5', versionId: null })

    expect(parseCivitaiLink(`https://${page}?modelVersionId=7`)).toEqual({
      modelId: '5',
      versionId: '7',
    })

    expect(parseCivitaiLink('urn:air:anima:lora:civitai:5@7')).toEqual({
      modelId: '5',
      versionId: '7',
    })
  })

  it('refuses other sites and pages', () => {
    expect(parseCivitaiLink('https://civitai.com.evil.example/models/5')).toBeNull()
    expect(parseCivitaiLink('http://civitai.com/models/5')).toBeNull()
    expect(parseCivitaiLink('https://civitai.com/images/5')).toBeNull()
    expect(parseCivitaiLink('owner/lora')).toBeNull()
  })
})

describe('civitai page', () => {
  it('lists only the versions for this model, with a hash', async () => {
    stubPage({ modelVersions: [version(1, 'Pony'), version(2, 'Anima')] })
    const check = await checkMlxLora({ link: 'civitai.com/models/5', base: ANIMA })

    expect(check.warning).toBeNull()

    expect(check.files).toEqual([
      {
        path: '20/a.safetensors',
        label: 'v2: a.safetensors',
        bytes: 1536,
        sha256: 'ab',
        revision: '2',
        trigger: 'anime style',
      },
    ])
  })

  it('warns when the page is for another model', async () => {
    stubPage({ modelVersions: [version(1, 'Pony')] })
    const check = await checkMlxLora({ link: 'civitai.com/models/5', base: ANIMA })

    expect(check.warning).toContain('Pony')
  })

  it('refuses a checkpoint and a version that only runs on the site', async () => {
    stubPage({ type: 'Checkpoint', modelVersions: [version(1, 'Anima')] })
    await expect(checkMlxLora({ link: 'civitai:5', base: ANIMA })).rejects.toThrow('Checkpoint')

    stubPage({ modelVersions: [{ ...version(1, 'Anima'), usageControl: 'Generation' }] })
    await expect(checkMlxLora({ link: 'civitai:5', base: ANIMA })).rejects.toThrow('no LoRA')
  })

  it('knows labels only for models the engine runs', () => {
    expect(fitsCivitaiBase('Flux.1 D', 'black-forest-labs/FLUX.1-dev')).toBe(true)
    expect(fitsCivitaiBase('Pony', ANIMA)).toBe(false)
    expect(fitsCivitaiBase(null, ANIMA)).toBe(false)
  })
})

describe('civitai key', () => {
  it('goes to Civitai and not to the file host', async () => {
    const seen = new Map<string, string | null>()

    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      const { hostname } = new URL(url)

      seen.set(hostname, new Headers(init?.headers).get('authorization'))

      if (hostname === 'civitai.com') {
        return Promise.resolve(redirectTo(BUCKET))
      }

      return Promise.resolve(new Response(''))
    })

    await assertCivitaiAccess({ versionId: '2', path: '20/a.safetensors' })

    expect(seen.get('civitai.com')).toBe('Bearer civitai_test_key_1')
    expect(seen.get(new URL(BUCKET).hostname)).toBeNull()
  })

  it('refuses a redirect to another host, and explains a refused download', async () => {
    const ref = { versionId: '2', path: '20/a.safetensors' }

    vi.stubGlobal('fetch', () => {
      return Promise.resolve(redirectTo('https://evil.r2.cloudflarestorage.com/x'))
    })

    await expect(assertCivitaiAccess(ref)).rejects.toThrow('does not allow')

    vi.stubGlobal('fetch', () => {
      return Promise.resolve(new Response('', { status: 401 }))
    })

    await expect(assertCivitaiAccess(ref)).rejects.toThrow('connect again in Settings')
  })
})

describe('first settings', () => {
  it('gives Anima Base its own steps and keeps the others', () => {
    const slow = firstSettingsOf('mflux-community/anima-base-mflux-q4', ANIMA)
    const turbo = firstSettingsOf('mflux-community/anima-turbo-mflux-q4', ANIMA)

    expect([slow.steps, slow.guidance]).toEqual([30, 4])
    expect(turbo).toEqual(NO_SETTINGS)
  })
})

describe('pinned LoRAs', () => {
  it('pins popular LoRAs only for models that take them', () => {
    for (const lora of POPULAR_LORAS) {
      expect(lora.revision).toMatch(LORA_REVISION)
      expect(linkOfLora(lora)).toContain(lora.revision)

      for (const base of lora.bases) {
        const own = modelPresetOf(base)

        expect([lora.title, own?.hasLoras]).toEqual([lora.title, true])
      }
    }
  })

  it('gives every speed LoRA one noise level per step, down to zero', () => {
    for (const lora of SPEED_LORAS) {
      expect(lora.steps).toBeGreaterThan(0)

      if (!isNil(lora.sigmas)) {
        expect([lora.title, lora.sigmas.length]).toEqual([lora.title, (lora.steps ?? 0) + 1])

        expect(lora.sigmas).toEqual(
          [...lora.sigmas].toSorted((a, b) => {
            return b - a
          }),
        )

        expect([lora.sigmas[0], lora.sigmas.at(-1)]).toEqual([1, 0])
      }
    }
  })

  it('has a speed LoRA for every slow model that takes LoRAs', () => {
    const covered = new Set(
      SPEED_LORAS.flatMap((lora) => {
        return lora.bases
      }),
    )

    for (const [base, model] of Object.entries({ ...IMAGE_PRESETS, ...VIDEO_PRESETS })) {
      if (model.hasLoras && (model.steps ?? 0) > 16) {
        expect([base, covered.has(base)]).toEqual([base, true])
      }
    }
  })

  it('sets steps only for speed LoRAs, and never pins one file twice for a model', () => {
    const keys: string[] = []

    for (const lora of POPULAR_LORAS) {
      for (const base of lora.bases) {
        keys.push(`${base} ${lora.repoId} ${lora.path}`)
      }
    }

    expect(new Set(keys).size).toBe(keys.length)

    for (const lora of POPULAR_LORAS) {
      expect([lora.title, isNil(lora.steps)]).toEqual([
        lora.title,
        lora.group !== 'speed' && lora.role !== 'reference-speed',
      ])
    }
  })

  it('uses the noise levels only with the number of steps they are for', () => {
    const sigmas = [1, 0.5, 0]
    const needs = { scale: 1, steps: 2, guidance: 1, scheduler: null, trigger: null, sigmas }
    const plain = { role: null, isRenoised: false, minSigma: null }
    const model = { ...MLX_MODEL, lora: { base: MLX_MODEL.base, ...needs, ...plain } }
    const choice = { preset: null, loras: [{ model, scale: 1 }], addOns: [] }

    expect(runSigmasOf(choice, 2)).toEqual(sigmas)
    expect(runSigmasOf(choice, 4)).toBeNull()
  })
})
