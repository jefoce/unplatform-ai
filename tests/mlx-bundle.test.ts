import { describe, expect, it, vi } from 'vitest'

import { runAddOnsOf } from '@/core/mlx/add-ons'
import {
  bundleOf,
  bundlePartsOf,
  bundleSettingsOf,
  onlyInBundle,
  singleLorasOf,
} from '@/core/mlx/bundles'
import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { runChoiceOf, runSettingsOf } from '@/core/mlx/model-variant'
import type { PopularLora } from '@/core/mlx/popular-loras'
import { type MlxRunSettings, NO_SETTINGS } from '@/core/mlx/run-settings'
import { runDraftOf } from '@/core/mlx/two-sizes'
import { upaiModelOf } from '@/core/mlx/upai-model'
import { addMlxBundle, addMlxModelWithFix } from '@/server/mlx/add-bundle'
import { addMlxLora } from '@/server/mlx/add-model'
import { loadMessageOf } from '@/server/mlx/run-message'

import { mlxModelFor } from './helpers/mlx-model'
import { required } from './helpers/required'

const H3 = mlxModelFor('MiniMaxAI/MiniMax-H3')
const WIDE = { width: 832, height: 480 }
const RUN = { preset: null, loras: [] }

const store = vi.hoisted(() => {
  return { models: [] as unknown[], patches: [] as unknown[], added: [] as unknown[] }
})

vi.mock('@/server/mlx/installed-models', async (original) => {
  return {
    ...(await original<object>()),
    listInstalledModels: () => {
      return Promise.resolve(store.models)
    },
    requireInstalledModel: () => {
      return Promise.resolve(store.models[0])
    },
    patchInstalledModel: (_id: string, patch: unknown) => {
      store.patches.push(patch)

      return Promise.resolve()
    },
  }
})

vi.mock('@/server/mlx/add-model', async (original) => {
  return {
    ...(await original<object>()),
    addMlxModel: () => {
      return Promise.resolve('new')
    },
    addLoraFile: (_id: string, body: { name: string }) => {
      store.added.push(body.name)

      return Promise.resolve()
    },
  }
})

vi.mock('@/server/mlx/picker-sync', () => {
  return { syncEndpoint: vi.fn(), handleInstalled: vi.fn() }
})

function installedOf(pinned: PopularLora): MlxInstalledModel {
  const { scale, steps, guidance, scheduler, sigmas, trigger, role, isRenoised, minSigma } = pinned
  const rules = { scale, steps, guidance, scheduler, sigmas, trigger, role, isRenoised, minSigma }

  return { ...H3, id: role ?? 'plain', name: pinned.title, lora: { base: H3.base, ...rules } }
}

function partsOf(loras: readonly MlxInstalledModel[] = []) {
  const bundle = bundleOf(H3.base)

  if (bundle === null) {
    throw new Error('No bundle')
  }

  return bundlePartsOf(bundle, loras)
}

const ADD_ONS = partsOf().map((part) => {
  return installedOf(part.pinned)
})

const H3_BUNDLE = required(bundleOf(H3.base), 'bundle')
const ON = bundleSettingsOf(NO_SETTINGS, H3_BUNDLE)

interface ChoiceParams {
  settings?: MlxRunSettings
  installed?: readonly MlxInstalledModel[]
  hasReferences?: boolean
}

function runOf(params: ChoiceParams = {}) {
  const { settings = ON, installed = ADD_ONS, hasReferences = true } = params
  const model = { ...H3, settings }
  const choice = runChoiceOf(model, { run: RUN, installed, hasReferences })

  return { model, choice, settings: runSettingsOf(model, choice) }
}

function startOf(settings: MlxRunSettings, loras: readonly MlxInstalledModel[]): string | null {
  return upaiModelOf({ ...H3, settings }, loras).capabilities.default_resolution ?? null
}

describe('mlx bundle for references', () => {
  it('holds the three tested add-ons and finds the ones the user has', () => {
    expect(
      ADD_ONS.map((addOn) => {
        return addOn.id
      }),
    ).toEqual(['reference-model', 'reference-speed', 'reference-motion'])

    const missing = partsOf(ADD_ONS.slice(0, 2)).filter((part) => {
      return part.added === null
    })

    expect(missing).toHaveLength(1)
    expect(bundleOf('Lightricks/LTX-2.5')).toBeNull()
  })

  it('draws in two sizes at 480p only', () => {
    expect(runDraftOf({ ...WIDE, ...runOf() })).toEqual({ width: 448, height: 256, steps: 3 })
    expect(runDraftOf({ width: 480, height: 832, ...runOf() })?.height).toBe(448)
    expect(runDraftOf({ width: 480, height: 480, ...runOf() })?.width).toBe(256)
    expect(runDraftOf({ width: 960, height: 544, ...runOf() })).toBeNull()
    expect(runDraftOf({ width: 1344, height: 768, ...runOf() })).toBeNull()
  })

  it('never runs half of the pair', () => {
    const noSpeed = { ...ON, addOns: { 'reference-speed': null } }

    const halves = [
      runOf({ settings: NO_SETTINGS }),
      runOf({ settings: noSpeed }),
      runOf({ hasReferences: false }),
      runOf({ installed: ADD_ONS.slice(0, 2) }),
    ]

    for (const run of halves) {
      expect(runDraftOf({ ...WIDE, ...run })).toBeNull()
      expect(runAddOnsOf({ model: run.model, installed: [] }, true)).toEqual([])

      expect(
        run.choice.addOns.some((addOn) => {
          return addOn.lora?.role === 'reference-motion'
        }),
      ).toBe(false)
    }
  })

  it('leaves the motion fix out of a clip of another size', () => {
    const rolesAt = (size: typeof WIDE) => {
      return loadMessageOf({ ...size, ...runOf(), seconds: 5, hasReferences: true }).loras.map(
        (lora) => {
          return lora.role
        },
      )
    }

    expect(rolesAt(WIDE)).toEqual(['reference-model', 'reference-speed', 'reference-motion'])
    expect(rolesAt({ width: 960, height: 544 })).toEqual(['reference-model', 'reference-speed'])
  })

  it('starts new clips at 480p while it is on and complete', () => {
    expect(startOf(ON, ADD_ONS)).toBe('480p')
    expect(startOf(ON, ADD_ONS.slice(0, 2))).toBe('544p')
    expect(startOf(NO_SETTINGS, ADD_ONS)).toBe('544p')
  })

  it('downloads only what is missing, after the license, and turns everything on', async () => {
    const settings = { ...NO_SETTINGS, steps: 20, addOns: { 'reference-speed': null } }

    store.models = [{ ...H3, settings }, ...ADD_ONS.slice(0, 1)]

    await expect(addMlxBundle(H3.id, false)).rejects.toThrow('license')
    expect(store.added).toEqual([])
    expect(store.patches).toEqual([])

    await addMlxBundle(H3.id, true)
    expect(store.added).toEqual(['Pika H3 Flex, 6 steps', 'Singularity V3 motion fix'])
    expect(store.patches).toEqual([{ settings: { ...settings, isTwoSize: true, addOns: {} } }])
  })
})

describe('mlx motion fix on its own', () => {
  it('keeps the motion fix out of the list of single LoRAs, in every version', () => {
    const titles = singleLorasOf(H3.base).map((lora) => {
      return lora.title
    })

    expect(titles).toContain('Pika H3 Flex, 6 steps')
    expect(titles).not.toContain('Singularity V3 motion fix')

    const other = { repoId: 'WAS/Minimax-h3_Singularity_v3_lora', label: 'lora_r64.safetensors' }

    expect(onlyInBundle({ base: H3.base, ...other })?.title).toBe(
      'Best tested setup for references',
    )

    expect(
      onlyInBundle({ base: H3.base, repoId: 'civitai:5', label: 'Singularity large' }),
    ).not.toBeNull()

    expect(
      onlyInBundle({ base: H3.base, repoId: 'owner/style', label: 'a.safetensors' }),
    ).toBeNull()

    expect(onlyInBundle({ base: 'Lightricks/LTX-2.5', ...other })).toBeNull()
  })

  it('refuses to add the motion fix alone, or to run an add-on as a plain LoRA', async () => {
    store.models = [H3]

    const body = {
      link: 'https://huggingface.co/WAS/Minimax-h3_Singularity_v3_lora',
      revision: 'a'.repeat(40),
      path: 'minimax_h3_singularity_v3_lora_r64_bf16.safetensors',
      name: 'Mine',
      hasAcceptedLicense: true,
    }

    await expect(addMlxLora(H3.id, body)).rejects.toThrow('Best tested setup')

    const run = { preset: null, loras: [{ id: 'reference-motion', strength: 100 }] }

    expect(() => {
      return runChoiceOf(H3, { run, installed: ADD_ONS, hasReferences: true })
    }).toThrow('not installed')
  })
})

describe('mlx fix that comes with a model', () => {
  const body = {
    link: 'https://huggingface.co/owner/model',
    revision: 'a'.repeat(40),
    name: 'Mine',
    icon: 'mlx',
    hasAcceptedLicense: true,
    runAs: null,
  } as const

  it.each([
    ['Qwen/Qwen-Image-2.1-Turbo', ['Texture-Fix decoder']],
    ['krea/Krea-2-Turbo', ['Texture-Fix decoder']],
    ['Tongyi-MAI/Z-Image-Turbo', []],
    ['MiniMaxAI/MiniMax-H3', []],
  ])('downloads with %s: %j', async (base, expected) => {
    store.models = [mlxModelFor(base)]
    store.added = []
    await addMlxModelWithFix(body)

    expect(store.added).toEqual(expected)
  })
})
