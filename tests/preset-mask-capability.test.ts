import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import {
  canTakeAreaRefs,
  canTakeMask,
  imageMaskRefMax,
  maskTransportForPreset,
} from '@/core/mask/images'
import type { MaskTransport } from '@/core/mask/transport'
import { DEFAULT_IMAGE_PRESET_ID, IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import { maskModelSwitch, maskPresetForRecord } from '@/features/image-generator/preset'

import { imagePreset } from './helpers/image-presets'
import { packPreset } from './helpers/pack-mask-presets'

interface MaskCapability {
  capable: boolean
  transport: MaskTransport
}

/**
 * Expected mask capability per built-in image preset.
 * OpenRouter's image API has no mask field, so a reference model guides.
 */
const EXPECTED: Record<string, MaskCapability> = {
  'gemini-nano-banana-3': { capable: true, transport: 'guide' },
  'gemini-nano-banana-2.1': { capable: true, transport: 'guide' },
  'gemini-3.1-flash-lite-image': { capable: true, transport: 'guide' },
  'gemini-3.1-flash-image': { capable: true, transport: 'guide' },
  'gemini-3-pro-image': { capable: true, transport: 'guide' },
  'gemini-2.5-flash-image': { capable: true, transport: 'guide' },
  'minimax-h3-image': { capable: true, transport: 'guide' },
  'seedream-5-5': { capable: true, transport: 'guide' },
  'seedream-5-0-flash': { capable: true, transport: 'guide' },
  'seedream-5-0-lite': { capable: true, transport: 'guide' },
  'seedream-5-0-pro': { capable: true, transport: 'guide' },
  'gpt-image-2.6-sunburst': { capable: true, transport: 'guide' },
  'gpt-image-2.6-flare': { capable: true, transport: 'guide' },
  'gpt-image-2.5-sunburst': { capable: true, transport: 'guide' },
  'gpt-image-2.5-flare': { capable: true, transport: 'guide' },
  'gpt-image-2': { capable: true, transport: 'guide' },
  'flux-3-1-image': { capable: true, transport: 'guide' },
  'flux-3-image-klein': { capable: true, transport: 'guide' },
  'muse-image-2': { capable: true, transport: 'guide' },
}

const capabilityOf = (preset: ImagePreset): MaskCapability => {
  return { capable: canTakeMask(preset), transport: maskTransportForPreset(preset, 0) }
}

describe('image preset mask capability', () => {
  it('declares the expected capability per preset id', () => {
    expect(
      IMAGE_PRESETS.map((preset) => {
        return preset.id
      }).sort(),
    ).toEqual(Object.keys(EXPECTED).sort())

    for (const preset of IMAGE_PRESETS) {
      expect(capabilityOf(preset), preset.id).toEqual(EXPECTED[preset.id])
    }
  })

  it('states the guide transport explicitly on every reference model', () => {
    for (const preset of IMAGE_PRESETS) {
      expect(preset.maskTransport, preset.id).toBe(EXPECTED[preset.id]?.transport)
    }
  })

  it('sends no native mask from any built-in', () => {
    for (const preset of IMAGE_PRESETS) {
      expect(isNil(preset.maskMax), preset.id).toBe(true)
      expect(isNil(preset.maskPrompts), preset.id).toBe(true)
    }
  })

  it('turns a guide model with one reference slot off masks', () => {
    const oneRef = {
      ...imagePreset('gemini-2.5-flash-image'),
      id: 'one-ref-guide',
      referenceMax: 1,
    }

    expect(canTakeMask(oneRef)).toBe(false)
    expect(maskModelSwitch(oneRef)).not.toBeNull()
  })

  it('offers a switch when every reference slot is reserved', () => {
    const twoRefs = {
      ...imagePreset('gemini-2.5-flash-image'),
      id: 'two-ref-guide',
      referenceMax: 2,
    }

    expect(canTakeMask(twoRefs)).toBe(true)
    expect(imageMaskRefMax(twoRefs)).toBe(0)
    expect(maskModelSwitch(twoRefs)).not.toBeNull()
  })
})

/**
 * Expected transport per mask model in the real Qwen 2.1 pack.
 * The pack declares native masks for the first three and guides Head Swap.
 */
const PACK_TRANSPORTS: Record<string, MaskTransport> = {
  'qwen-2-1-mask-areas': 'native-areas',
  'qwen-2-1-object-mover': 'native-areas',
  'qwen-2-1-object-remover': 'native-union',
  'qwen-2-1-head-swap': 'guide',
}

describe('pack mask models', () => {
  it('marks every pack mask model mask capable with its transport', () => {
    for (const [id, transport] of Object.entries(PACK_TRANSPORTS)) {
      const preset = packPreset(id)

      expect(canTakeMask(preset), id).toBe(true)
      expect(maskTransportForPreset(preset, 0), id).toBe(transport)
    }
  })

  it('leaves Z-Image text-to-image without a mask', () => {
    const preset = packPreset('z-image')

    expect(canTakeMask(preset)).toBe(false)
    expect(imageMaskRefMax(preset)).toBe(0)
  })

  it('keeps a native mask capable with no reference slot', () => {
    const preset = packPreset('qwen-2-1-object-remover')

    const noRefs = {
      ...preset,
      referenceMax: 0,
      params: preset.params.filter((param) => {
        return param !== 'input_references'
      }),
    }

    expect(canTakeMask(noRefs)).toBe(true)
    expect(maskTransportForPreset(noRefs, 0)).toBe('native-union')
  })

  it('opens a native model with refs disabled and no dead-end switch', () => {
    const preset = packPreset('qwen-2-1-object-remover')

    expect(canTakeMask(preset)).toBe(true)
    expect(canTakeAreaRefs(preset)).toBe(false)
    expect(maskModelSwitch(preset)).toBeNull()
  })
})

describe('tool model mask switch', () => {
  it('falls back to the default mask preset for a tool model id', () => {
    const toolId = 'custom.mock-ready.core-upscale-image-7b'
    const preset = maskPresetForRecord(toolId, toolId)

    expect(preset?.id).toBe(DEFAULT_IMAGE_PRESET_ID)
  })
})
