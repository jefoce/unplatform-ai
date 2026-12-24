import os from 'node:os'

import { isNil } from 'lodash-es'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { referenceSpecOf, referenceText, runAddOnsOf } from '@/core/mlx/add-ons'
import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { popularLoraOf } from '@/core/mlx/lora-recipes'
import type { LoraRole } from '@/core/mlx/lora-roles'
import { runChoiceOf, runSettingsOf, runSigmasOf } from '@/core/mlx/model-variant'
import { POPULAR_LORAS } from '@/core/mlx/popular-loras'
import { type AddOnSettings, type MlxRunSettings, NO_SETTINGS } from '@/core/mlx/run-settings'
import { canDrawTwoSizes, runDraftOf } from '@/core/mlx/two-sizes'
import { lorasFor, upaiModelOf } from '@/core/mlx/upai-model'
import type { UpaiReferenceCounts } from '@/core/protocol/upai'
import { runShapeOf } from '@/server/mlx/memory-guard'

import { mlxModelFor } from './helpers/mlx-model'

const LTX = mlxModelFor('Lightricks/LTX-2.5')
const H3 = mlxModelFor('MiniMaxAI/MiniMax-H3')

const PLAIN = {
  scale: 1,
  steps: null,
  guidance: null,
  scheduler: null,
  trigger: null,
  sigmas: null,
  isRenoised: false,
}

function addOn(role: LoraRole | null, model = LTX): MlxInstalledModel {
  return {
    ...model,
    id: `${role ?? 'plain'}-add-on`,
    name: role ?? 'plain',
    lora: { ...PLAIN, base: model.base, role },
  }
}

function withChoice(model: MlxInstalledModel, addOns: AddOnSettings): MlxInstalledModel {
  return { ...model, settings: { ...NO_SETTINGS, addOns } }
}

function idsOf(model: MlxInstalledModel, installed: MlxInstalledModel[], has: boolean): string[] {
  return runAddOnsOf({ model, installed }, has).map((item) => {
    return item.id
  })
}

function offered(model: MlxInstalledModel, installed: MlxInstalledModel[]): UpaiReferenceCounts {
  return upaiModelOf(model, lorasFor(model, installed)).capabilities.references
}

function textOf(model: MlxInstalledModel, installed: MlxInstalledModel): string | null {
  const spec = referenceSpecOf(model, [installed])

  if (isNil(spec)) {
    return null
  }

  return referenceText(spec)
}

const SLOTS = addOn('slots')
const SHEET = addOn('sheet')
const DETAIL = addOn('detail')
const H3_REFERENCES = addOn('reference-model', H3)

const FLEX: MlxInstalledModel = {
  ...addOn('reference-speed', H3),
  lora: {
    ...PLAIN,
    base: H3.base,
    role: 'reference-speed',
    steps: 6,
    sigmas: [1, 0.75, 0.5, 0.25, 0.1, 0.04, 0],
    isRenoised: true,
  },
}

describe('mlx add-ons', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses the first reference add-on until the user picks another or none', () => {
    const installed = [SHEET, SLOTS]

    expect(idsOf(LTX, installed, true)).toEqual([SLOTS.id])
    expect(idsOf(withChoice(LTX, { references: SHEET.id }), installed, true)).toEqual([SHEET.id])
    expect(idsOf(withChoice(LTX, { references: null }), installed, true)).toEqual([])
    expect(idsOf(withChoice(LTX, { references: 'deleted' }), installed, true)).toEqual([SLOTS.id])
  })

  it('keeps reference add-ons out of a clip without references, and combines the detail pass', () => {
    const installed = [SLOTS, DETAIL]
    const model = withChoice(LTX, { detail: DETAIL.id })

    expect(idsOf(LTX, installed, false)).toEqual([])
    expect(idsOf(model, installed, false)).toEqual([DETAIL.id])
    expect(idsOf(model, installed, true)).toEqual([SLOTS.id, DETAIL.id])
  })

  it('offers references in the picker only with an add-on that is on', () => {
    expect(offered(LTX, []).image.max).toBe(0)
    expect(offered(LTX, [SLOTS])).toMatchObject({ image: { max: 5 }, audio: { max: 2 } })
    expect(offered(withChoice(LTX, { references: null }), [SLOTS]).image.max).toBe(0)
    expect(offered(LTX, [H3_REFERENCES]).image.max).toBe(0)
    expect(offered(H3, [H3_REFERENCES])).toMatchObject({ video: { max: 3 }, audio: { max: 3 } })
    expect(referenceSpecOf(H3, [H3_REFERENCES])?.total).toBe(12)

    expect(textOf(LTX, SLOTS)).toBe('References in one clip: 5 pictures, 2 sounds, up to 7 in all.')

    // The speed add-on alone cannot read a reference.
    expect(referenceSpecOf(H3, [FLEX])).toBeNull()
  })

  it('leaves add-ons out of the LoRA menu of the tab', () => {
    const plain = addOn(null)
    const { capabilities } = upaiModelOf(LTX, [SLOTS, DETAIL, plain])

    expect(capabilities.loras).toEqual([{ id: plain.id, name: 'plain', trigger: null }])
  })

  it('runs MiniMax-H3 with the steps and noise levels of the speed add-on', () => {
    const turbo = addOn(null, H3)
    const fast = { ...turbo, id: 'turbo', lora: { ...PLAIN, base: H3.base, role: null, steps: 8 } }
    const installed = [H3_REFERENCES, FLEX, fast]
    const run = { preset: null, loras: [{ id: 'turbo', strength: 100 }] }
    const choice = runChoiceOf(H3, { run, installed, hasReferences: true })
    const { steps } = runSettingsOf(H3, choice)

    expect(steps).toBe(6)
    expect(runSigmasOf(choice, steps)).toHaveLength(7)
    // A speed LoRA made for clips without references would spoil the picture.
    expect(choice.loras).toEqual([])
    expect(runChoiceOf(H3, { run, installed, hasReferences: false }).loras).toHaveLength(1)
  })

  it('never counts on the low-memory mode of MiniMax-H3 with the reference model', () => {
    vi.spyOn(os, 'totalmem').mockReturnValue(32e9)

    const installed = [H3_REFERENCES]
    const run = { preset: null, loras: [] }
    const size = { width: 960, height: 544, seconds: 5 }
    const heavy = { ...H3, files: [{ path: 'a.safetensors', bytes: 48.2e9, sha256: null }] }

    const isStreamed = [false, true].map((hasReferences) => {
      const choice = runChoiceOf(heavy, { run, installed, hasReferences })

      return runShapeOf({ model: heavy, ...size, choice }).isStreamed
    })

    expect(isStreamed).toEqual([true, false])
  })

  it('pins an add-on for every role', () => {
    const roles = POPULAR_LORAS.map((lora) => {
      return lora.role
    })

    for (const role of [
      'slots',
      'sheet',
      'detail',
      'reference-model',
      'reference-speed',
      'reference-motion',
    ]) {
      expect(roles).toContain(role)
    }

    expect(
      popularLoraOf('Sawfwair/MiniMax-H3-Ref2VA-MLX-8bit', 'transformer.safetensors')?.role,
    ).toBe('reference-model')
  })
})

describe('mlx two sizes and motion fix', () => {
  it('draws in two sizes only at 480p, with references, the speed add-on and the switch on', () => {
    const installed = [H3_REFERENCES, FLEX]
    const wide = { width: 832, height: 480 }
    const run = { preset: null, loras: [] }

    const draftOf = (settings: Partial<MlxRunSettings>, size = wide, hasReferences = true) => {
      const model = { ...H3, settings: { ...NO_SETTINGS, ...settings } }
      const choice = runChoiceOf(model, { run, installed, hasReferences })

      return runDraftOf({ ...size, choice, settings: runSettingsOf(model, choice) })
    }

    const isTwoSize = true

    expect(draftOf({ isTwoSize })).toEqual({ width: 448, height: 256, steps: 3 })
    expect(draftOf({ isTwoSize }, { width: 480, height: 832 })?.height).toBe(448)
    expect(draftOf({ isTwoSize }, { width: 480, height: 480 })?.width).toBe(256)
    expect(draftOf({})).toBeNull()
    expect(draftOf({ isTwoSize }, { width: 960, height: 544 })).toBeNull()
    expect(draftOf({ isTwoSize }, { width: 1344, height: 768 })).toBeNull()
    expect(draftOf({ isTwoSize }, wide, false)).toBeNull()
    expect(draftOf({ isTwoSize, addOns: { 'reference-speed': null } })).toBeNull()

    expect(canDrawTwoSizes(H3, installed)).toBe(true)
    expect(canDrawTwoSizes(H3, [FLEX])).toBe(false)
    expect(canDrawTwoSizes(withChoice(H3, { 'reference-speed': null }), installed)).toBe(false)
  })

  it('loads the motion fix only when it was chosen and the clip has references', () => {
    const motion = addOn('reference-motion', H3)
    const installed = [H3_REFERENCES, FLEX, motion]
    const chosen = withChoice(H3, { 'reference-motion': motion.id })

    expect(idsOf(H3, installed, true)).not.toContain(motion.id)
    expect(idsOf(chosen, installed, true)).toEqual([H3_REFERENCES.id, FLEX.id, motion.id])
    expect(idsOf(chosen, installed, false)).toEqual([])
  })
})
