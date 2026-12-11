import { describe, expect, it } from 'vitest'

import { regionsFromCount } from '@/core/mask/regions'
import type { MaskTransport } from '@/core/mask/transport'
import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { MASK_DISABLED_REASON, validateMaskInput } from '@/core/validation/mask'

const MASK_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3400'
const PNG = 'data:image/png;base64,AAAA'

function input(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return {
    presetId: SEEDREAM_5_FLASH.id,
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...overrides,
  }
}

interface MaskInputParams {
  areas: number
  transport: MaskTransport
  references?: string[]
  maskRefIds?: string[]
}

function maskInput(params: MaskInputParams): ImageGenerationInput {
  const { areas, transport, references = [], maskRefIds = [] } = params

  return input({
    maskPrimaryImageId: MASK_ID,
    references,
    maskRefIds,
    masks: [PNG],
    maskMode: { transport, feather: 0, regions: regionsFromCount(areas) },
  })
}

const NO_ROOM: ImagePreset = { ...SEEDREAM_5_FLASH, referenceMax: 1 }
const GUIDE_ROOM: ImagePreset = { ...SEEDREAM_5_FLASH, referenceMax: 2 }

const NATIVE_AREAS: ImagePreset = {
  ...SEEDREAM_5_FLASH,
  maskTransport: 'native-areas',
  maskMax: 2,
  maskPrompts: true,
  referenceMax: 5,
}

describe('validateMaskInput', () => {
  it('rejects a model that cannot take a mask', () => {
    const reason = validateMaskInput({
      preset: NO_ROOM,
      input: maskInput({ areas: 1, transport: 'guide' }),
    })

    expect(reason).toBe(MASK_DISABLED_REASON)
  })

  it('ignores a plain input', () => {
    const reason = validateMaskInput({ preset: NO_ROOM, input: input() })

    expect(reason).toBeNull()
  })

  it('accepts a valid guide mask', () => {
    const reason = validateMaskInput({
      preset: GUIDE_ROOM,
      input: maskInput({ areas: 1, transport: 'guide' }),
    })

    expect(reason).toBeNull()
  })

  it('rejects a mask primary with no mask files', () => {
    const reason = validateMaskInput({
      preset: GUIDE_ROOM,
      input: { ...maskInput({ areas: 1, transport: 'guide' }), masks: [] },
    })

    expect(reason).toContain('mask files are missing')
  })

  it('rejects a mask primary with no mask mode', () => {
    const reason = validateMaskInput({
      preset: GUIDE_ROOM,
      input: { ...maskInput({ areas: 1, transport: 'guide' }), maskMode: undefined },
    })

    expect(reason).toContain('mask files are missing')
  })

  it('rejects a transport that differs from the recomputed one', () => {
    const reason = validateMaskInput({
      preset: GUIDE_ROOM,
      input: maskInput({ areas: 1, transport: 'native-union' }),
    })

    expect(reason).toContain('transport')
  })

  it('rejects a mask whose images exceed the reference cap', () => {
    const reason = validateMaskInput({
      preset: GUIDE_ROOM,
      input: maskInput({
        areas: 1,
        transport: 'guide',
        references: ['ref-a', 'ref-b'],
      }),
    })

    expect(reason).toContain('slots')
  })

  it('rejects more areas than maskMax with no union fallback', () => {
    const reason = validateMaskInput({
      preset: NATIVE_AREAS,
      input: maskInput({ areas: 3, transport: 'native-areas' }),
    })

    expect(reason).toContain('2')
  })
})
