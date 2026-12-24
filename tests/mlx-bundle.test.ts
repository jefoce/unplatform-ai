import { describe, expect, it, vi } from 'vitest'

import { runAddOnsOf } from '@/core/mlx/add-ons'
import { bundleOf, bundlePartsOf, bundleSettingsOf } from '@/core/mlx/bundles'
import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { runChoiceOf, runSettingsOf } from '@/core/mlx/model-variant'
import type { PopularLora } from '@/core/mlx/popular-loras'
import { type MlxRunSettings, NO_SETTINGS } from '@/core/mlx/run-settings'
import { runDraftOf } from '@/core/mlx/two-sizes'
import { upaiModelOf } from '@/core/mlx/upai-model'
import { addMlxBundle } from '@/server/mlx/add-bundle'
import { loadMessageOf } from '@/server/mlx/run-message'

import { mlxModelFor } from './helpers/mlx-model'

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
    addMlxLora: (_id: string, body: { name: string }) => {
      store.added.push(body.name)

      return Promise.resolve()
    },
  }
})

vi.mock('@/server/mlx/picker-sync', () => {
  return { syncEndpoint: vi.fn(), handleInstalled: vi.fn() }
})

function installedOf(pinned: PopularLora): MlxInstalledModel {
  const { scale, steps, guidance, scheduler, sigmas, trigger, role, isRenoised } = pinned
  const rules = { scale, steps, guidance, scheduler, sigmas, trigger, role, isRenoised }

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

const ON = bundleSettingsOf(NO_SETTINGS)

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
      return loadMessageOf({ ...size, ...runOf(), seconds: 5 }).loras.map((lora) => {
        return lora.role
      })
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
