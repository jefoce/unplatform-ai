import { describe, expect, it } from 'vitest'

import { imageMaskRefMax, maskTransportForPreset } from '@/core/mask/images'
import { MASK_TRANSPORTS, maskTransportFor } from '@/core/mask/transport'
import { GEMINI_31_FLASH_IMAGE } from '@/core/presets/image/gemini/gemini-3.1-flash-image'
import { maskCardWarning } from '@/features/image-generator/preset'

describe('mask transport contract', () => {
  it('lists every transport, including a native API mask', () => {
    expect(MASK_TRANSPORTS).toEqual(['native-areas', 'native-union', 'api', 'guide'])
  })

  it('chooses native-areas when the model supports per-area masks', () => {
    expect(
      maskTransportFor({ maskMax: 4, maskPrompts: true, hasMasksV2Feature: true, areaCount: 2 }),
    ).toBe('native-areas')
  })

  it('chooses native-union when the model declares fewer masks', () => {
    expect(maskTransportFor({ maskMax: 1, areaCount: 2 })).toBe('native-union')
  })

  it('chooses native-union when the model has no mask prompts', () => {
    expect(maskTransportFor({ maskMax: 4, areaCount: 2, hasMasksV2Feature: true })).toBe(
      'native-union',
    )
  })

  it('chooses native-union when the model lacks the v2 mask feature', () => {
    expect(maskTransportFor({ maskMax: 4, maskPrompts: true, areaCount: 2 })).toBe('native-union')
  })

  it('keeps the API preset transport', () => {
    expect(maskTransportFor({ apiTransport: 'native-union', areaCount: 2 })).toBe('native-union')
    expect(maskTransportFor({ apiTransport: 'native-areas', areaCount: 2 })).toBe('native-areas')
  })

  it('keeps a native API mask transport the preset declares', () => {
    expect(maskTransportFor({ apiTransport: 'api', maskMax: 4, areaCount: 2 })).toBe('api')
  })

  it('keeps the guide transport when the preset asks for it', () => {
    expect(maskTransportFor({ apiTransport: 'guide', maskMax: 4, areaCount: 2 })).toBe('guide')
  })

  it('chooses guide without mask support', () => {
    expect(maskTransportFor({ areaCount: 2 })).toBe('guide')
    expect(maskTransportFor({ maskMax: 0, areaCount: 2 })).toBe('guide')
  })
})

describe('preset mask transport', () => {
  const masked = {
    ...GEMINI_31_FLASH_IMAGE,
    maskTransport: undefined,
    maskMax: 4,
    maskPrompts: true,
  }

  it('reads maskMax and maskPrompts from the preset', () => {
    expect(maskTransportForPreset(masked, 2)).toBe('native-areas')
    expect(maskTransportForPreset({ ...masked, maskPrompts: false }, 2)).toBe('native-union')
  })

  it('keeps the native transport without input references', () => {
    const preset = {
      ...masked,
      params: masked.params.filter((param) => {
        return param !== 'input_references'
      }),
    }

    expect(maskTransportForPreset(preset, 2)).toBe('native-areas')
  })

  it('stays on the guide without input references when the model has no native mask', () => {
    const preset = {
      ...GEMINI_31_FLASH_IMAGE,
      params: GEMINI_31_FLASH_IMAGE.params.filter((param) => {
        return param !== 'input_references'
      }),
    }

    expect(maskTransportForPreset(preset, 2)).toBe('guide')
  })
})

describe('mask slot maths', () => {
  it('counts zero slots and names the disabled transport', () => {
    const preset = { ...GEMINI_31_FLASH_IMAGE, referenceMax: 0 }

    expect(imageMaskRefMax(preset)).toBe(0)
    expect(maskCardWarning(preset, 0)).toContain("can't use reference images")
  })

  it('never returns a negative ref count', () => {
    const preset = { ...GEMINI_31_FLASH_IMAGE, referenceMax: 0 }

    expect(imageMaskRefMax(preset)).toBe(0)
  })
})
