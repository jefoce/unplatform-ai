import { afterEach, describe, expect, it } from 'vitest'

import { IMAGE_REFERENCE_MAX } from '@/core/constants'
import { canTakeMask, imageMaskRefMax } from '@/core/mask/images'
import { maskReferenceIdsOf } from '@/core/mask/input-images'
import {
  DEFAULT_IMAGE_PRESET_ID,
  findImagePreset,
  setRuntimeImagePresets,
} from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import { modelSwitchNotice } from '@/core/presets/reuse-notice'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { referenceBlockReason } from '@/features/generator/reference-rules'
import {
  imageCountBlockReason,
  maskModelSwitch,
  maskPresetForRecord,
} from '@/features/image-generator/preset'
import { maskRefLimitReason } from '@/features/tools/mask/mask-ref-reason'

import { imagePreset } from './helpers/image-presets'
import { packPreset } from './helpers/pack-mask-presets'
import { required } from './helpers/required'

const defaultPreset = required(findImagePreset(DEFAULT_IMAGE_PRESET_ID), 'the default image preset')

const blockedPreset = { ...imagePreset('seedream-5-0-flash'), referenceMax: 0 }

const switchState = {
  reason: `${blockedPreset.title} can't use reference images for masks.`,
  label: `Switch to ${defaultPreset.title}`,
}

describe('mask model switch', () => {
  it('names the blocked model and the default mask model', () => {
    expect(maskModelSwitch(blockedPreset)).toEqual(switchState)
  })

  it('has no switch on a mask-capable model', () => {
    expect(maskModelSwitch(defaultPreset)).toBeNull()
  })
})

describe('mask reference limit reason', () => {
  it('shows the model switch reason while the model is blocked', () => {
    expect(maskRefLimitReason({ count: 0, max: 0, modelSwitch: switchState })).toBe(
      switchState.reason,
    )
  })

  it('never reports up to zero references', () => {
    const reason = maskRefLimitReason({ count: 0, max: 0, modelSwitch: null })

    expect(reason).not.toBeNull()
    expect(reason).not.toContain('up to 0')
  })

  it('reports the cap once the list is full', () => {
    expect(maskRefLimitReason({ count: 2, max: 2, modelSwitch: null })).toBe(
      'This model takes up to 2 references.',
    )

    expect(maskRefLimitReason({ count: 1, max: 2, modelSwitch: null })).toBeNull()
  })
})

describe('image count on a blocked model', () => {
  it('offers the model switch instead of up to zero images', () => {
    const reason = imageCountBlockReason({ preset: blockedPreset, refCount: 0, areaCount: 1 })

    expect(reason).toBe(switchState.reason)
    expect(reason).not.toContain('up to 0')
  })
})

describe('all-reserved reference model', () => {
  const reservedPreset = { ...imagePreset('flux-3-image-klein'), referenceMax: 2 }

  it('is mask capable yet offers a switch because it has no free area ref', () => {
    expect(canTakeMask(reservedPreset)).toBe(true)
    expect(imageMaskRefMax(reservedPreset)).toBe(0)
    expect(maskModelSwitch(reservedPreset)).not.toBeNull()
  })

  it('reports the switch reason instead of up to zero references', () => {
    const reason = maskRefLimitReason({
      count: 0,
      max: 0,
      modelSwitch: maskModelSwitch(reservedPreset),
    })

    expect(reason).toBe(`${reservedPreset.title} can't use reference images for masks.`)
  })
})

describe('mask preset from a record', () => {
  it('prefers the record model when it has free area references', () => {
    const preset = maskPresetForRecord('flux-3-image-klein', DEFAULT_IMAGE_PRESET_ID)

    expect(preset?.id).toBe('flux-3-image-klein')
  })

  it('falls back to the bar model when the record model has no free slots', () => {
    expect(maskPresetForRecord('missing-model', 'flux-3-image-klein')?.id).toBe(
      'flux-3-image-klein',
    )
  })

  it('falls back to the default when the bar model cannot take references either', () => {
    expect(maskPresetForRecord(undefined, 'missing-model')?.id).toBe(DEFAULT_IMAGE_PRESET_ID)
  })

  it('keeps a native record model with no free area references and no switch', () => {
    const native = packPreset('qwen-2-1-object-remover')

    setRuntimeImagePresets([native])

    expect(maskPresetForRecord(native.id, DEFAULT_IMAGE_PRESET_ID)?.id).toBe(native.id)
    expect(maskModelSwitch(native)).toBeNull()
  })
})

afterEach(() => {
  setRuntimeImagePresets([])
})

describe('mask switch toast', () => {
  it('names the model it switched to', () => {
    expect(modelSwitchNotice(defaultPreset.title)).toBe(`Switched to ${defaultPreset.title}.`)
  })
})

describe('zero reference image models', () => {
  it('does not call an image model image-only', () => {
    expect(referenceBlockReason({ kind: 'image', max: 0, room: 0, isImageOnly: true })).toBe(
      'This model does not take image references',
    )
  })
})

describe('free mask reference slots', () => {
  const guidePreset = imagePreset('gemini-3-pro-image')

  const nativePreset: ImagePreset = {
    ...guidePreset,
    maskTransport: undefined,
    maskMax: 4,
    maskPrompts: true,
  }

  const aboveCapPreset: ImagePreset = { ...guidePreset, referenceMax: IMAGE_REFERENCE_MAX + 4 }

  function freeSlotsFromIds(preset: ImagePreset): number {
    const references = Array.from({ length: 40 }, (_, index) => {
      return `ref-${index}`
    })

    const maskRefIds = Array.from({ length: 40 }, (_, index) => {
      return `mask-${index}`
    })

    const input = {
      references,
      maskPrimaryImageId: 'primary',
      maskRefIds,
    } as unknown as ImageGenerationInput

    return maskReferenceIdsOf(input, preset).length - 1
  }

  it('agrees on a guide preset', () => {
    expect(freeSlotsFromIds(guidePreset)).toBe(imageMaskRefMax(guidePreset))
  })

  it('agrees on a native preset', () => {
    expect(freeSlotsFromIds(nativePreset)).toBe(imageMaskRefMax(nativePreset))
  })

  it('agrees on a preset above the shared reference cap', () => {
    expect(freeSlotsFromIds(aboveCapPreset)).toBe(imageMaskRefMax(aboveCapPreset))
  })
})
