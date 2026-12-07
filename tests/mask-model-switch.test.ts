import { describe, expect, it } from 'vitest'

import { DEFAULT_IMAGE_PRESET_ID, findImagePreset } from '@/core/presets/image'
import { modelSwitchNotice } from '@/core/presets/reuse-notice'
import { referenceBlockReason } from '@/features/generator/reference-rules'
import { imageCountBlockReason, maskModelSwitch } from '@/features/image-generator/preset'
import { maskRefLimitReason } from '@/features/tools/mask/mask-ref-reason'

import { imagePreset } from './helpers/image-presets'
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
