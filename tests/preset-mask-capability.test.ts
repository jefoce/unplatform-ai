import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import type { MaskTransport } from '@/core/mask/transport'
import { IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import {
  imageMaskRefMax,
  isImageMaskCapable,
  maskModelSwitch,
  maskTransportForPreset,
} from '@/features/image-generator/preset'

import { imagePreset } from './helpers/image-presets'

interface MaskCapability {
  capable: boolean
  transport: MaskTransport
}

/**
 * Expected mask capability per built-in image preset.
 * OpenRouter's image API has no mask field, so a reference model guides.
 */
const EXPECTED: Record<string, MaskCapability> = {
  'gemini-nano-banana-2.1': { capable: true, transport: 'guide' },
  'gemini-3.1-flash-lite-image': { capable: true, transport: 'guide' },
  'gemini-3.1-flash-image': { capable: true, transport: 'guide' },
  'gemini-3-pro-image': { capable: true, transport: 'guide' },
  'gemini-2.5-flash-image': { capable: true, transport: 'guide' },
  'seedream-5-0-flash': { capable: true, transport: 'guide' },
  'seedream-5-0-lite': { capable: true, transport: 'guide' },
  'seedream-5-0-pro': { capable: true, transport: 'guide' },
  'gpt-image-2.6-sunburst': { capable: true, transport: 'guide' },
  'gpt-image-2.6-flare': { capable: true, transport: 'guide' },
  'gpt-image-2.5-sunburst': { capable: true, transport: 'guide' },
  'gpt-image-2.5-flare': { capable: true, transport: 'guide' },
  'gpt-image-2': { capable: true, transport: 'guide' },
  'flux-3-image-klein': { capable: true, transport: 'guide' },
}

const capabilityOf = (preset: ImagePreset): MaskCapability => {
  return { capable: isImageMaskCapable(preset), transport: maskTransportForPreset(preset, 0) }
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

    expect(isImageMaskCapable(oneRef)).toBe(false)
    expect(maskModelSwitch(oneRef)).not.toBeNull()
  })

  it('offers a switch when every reference slot is reserved', () => {
    const twoRefs = {
      ...imagePreset('gemini-2.5-flash-image'),
      id: 'two-ref-guide',
      referenceMax: 2,
    }

    expect(isImageMaskCapable(twoRefs)).toBe(true)
    expect(imageMaskRefMax(twoRefs)).toBe(0)
    expect(maskModelSwitch(twoRefs)).not.toBeNull()
  })
})
