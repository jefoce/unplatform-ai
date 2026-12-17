import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { canTakeMask, imageMaskRefMax, maskTransportForPreset } from '@/core/mask/images'
import { setRuntimeImagePresets } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import { MASK_DISABLED_REASON, validateMaskInput } from '@/core/validation/mask'
import { imageDraftForPreset } from '@/features/image-generator/image-draft'
import { imageInputFromState } from '@/features/image-generator/image-submit-input'
import { useMaskAvailabilityStore } from '@/features/image-generator/mask-availability'
import {
  defaultMaskPreset,
  imageCountBlockReason,
  maskModelSwitch,
  maskPresetForRecord,
  NO_MASK_MODEL_HINT,
  noMaskModelReason,
} from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { imagePreset } from './helpers/image-presets'
import { packPreset } from './helpers/pack-mask-presets'

const MASK_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3400'
const PNG = 'data:image/png;base64,AAAA'

const AREAS = packPreset('qwen-2-1-mask-areas')
const UNION = packPreset('qwen-2-1-object-remover')
const SLOTS = packPreset('qwen-2-1-head-swap')
const TEXT = packPreset('z-image')
const SUNBURST = imagePreset('gpt-image-2.6-sunburst')

function maskDocOf(areaCount: number, refCount = 0): MaskDoc {
  const createdAt = new Date(0).toISOString()

  return {
    schemaVersion: 2,
    primaryImageId: MASK_ID,
    primaryVersionId: null,
    areas: Array.from({ length: areaCount }, (_value, index) => {
      return {
        id: `area-${String(index + 1)}`,
        shape: 'rect',
        rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
        maskFile: `mask-${String(index + 1)}`,
        refId: index < refCount ? `ref-${String(index + 1)}` : null,
        refVersionId: null,
        createdAt,
      }
    }),
  }
}

function readyOnly(presets: ImagePreset[]): void {
  useMaskAvailabilityStore.setState({ isLoaded: true, ready: presets })
}

function setMaskDraft(preset: ImagePreset, areaCount = 1, refCount = 0): void {
  useImageGeneratorStore.setState({
    presetId: preset.id,
    prompt: 'a cat',
    count: 1,
    aspectRatio: preset.defaultAspectRatio,
    resolution: preset.defaultResolution,
    quality: null,
    background: null,
    complexity: null,
    references: [],
    seed: null,
    maskPrimaryImageId: MASK_ID,
    maskSourceRecordId: null,
    maskDoc: maskDocOf(areaCount, refCount),
    masks: [PNG],
  })
}

beforeEach(() => {
  setRuntimeImagePresets([AREAS, UNION, SLOTS, TEXT])
  useMaskAvailabilityStore.setState({ isLoaded: false, ready: [] })
  setMaskDraft(SUNBURST)

  useImageGeneratorStore.setState({
    maskPrimaryImageId: null,
    maskDoc: null,
    masks: [],
    prompt: '',
  })
})

describe('mask model matrix', () => {
  it('native areas keeps masks on and needs no area refs', () => {
    expect(canTakeMask(AREAS)).toBe(true)
    expect(maskTransportForPreset(AREAS, 1)).toBe('native-areas')
    expect(imageMaskRefMax(AREAS)).toBe(0)
    expect(maskModelSwitch(AREAS)).toBeNull()
  })

  it('native union keeps masks on and merges areas', () => {
    expect(canTakeMask(UNION)).toBe(true)
    expect(maskTransportForPreset(UNION, 2)).toBe('native-union')
    expect(maskModelSwitch(UNION)).toBeNull()
  })

  it('guide free refs keeps masks on with area refs', () => {
    expect(canTakeMask(SUNBURST)).toBe(true)
    expect(maskTransportForPreset(SUNBURST, 1)).toBe('guide')
    expect(imageMaskRefMax(SUNBURST)).toBeGreaterThan(0)
    expect(maskModelSwitch(SUNBURST)).toBeNull()
  })

  it('guide slots only offers a switch to an available model', () => {
    readyOnly([SUNBURST])

    expect(canTakeMask(SLOTS)).toBe(true)
    expect(maskTransportForPreset(SLOTS, 1)).toBe('guide')
    expect(imageMaskRefMax(SLOTS)).toBe(0)
    expect(maskModelSwitch(SLOTS)?.label).toBe(`Switch to ${SUNBURST.title}`)
  })

  it('reference max 1 turns masks off', () => {
    expect(canTakeMask(TEXT)).toBe(false)
    expect(imageMaskRefMax(TEXT)).toBe(0)
  })

  it('text to image turns masks off', () => {
    expect(maskTransportForPreset(TEXT, 1)).toBe('guide')
    expect(canTakeMask(TEXT)).toBe(false)
    expect(maskModelSwitch(TEXT)?.reason).toContain("can't use reference images")
  })

  it('shows the hint when no available target exists', () => {
    readyOnly([])

    expect(defaultMaskPreset()).toBeNull()
    expect(maskModelSwitch(TEXT)).toBeNull()

    expect(imageCountBlockReason({ preset: TEXT, refCount: 0, areaCount: 0 })).toContain(
      NO_MASK_MODEL_HINT,
    )

    expect(noMaskModelReason(TEXT)).toContain(NO_MASK_MODEL_HINT)
  })

  it('never treats an unreachable custom model as available', () => {
    const nvda: ImagePreset = { ...AREAS, id: 'nvda-offline', title: 'NVDA offline' }

    readyOnly([SUNBURST])

    expect(maskPresetForRecord(nvda.id, SUNBURST.id)?.id).toBe(SUNBURST.id)

    readyOnly([])

    expect(maskPresetForRecord(nvda.id, nvda.id)).toBeNull()
  })

  it('prefers the record model, then the bar model, then the default', () => {
    readyOnly([AREAS, SUNBURST])
    expect(maskPresetForRecord(AREAS.id, SUNBURST.id)?.id).toBe(AREAS.id)

    readyOnly([SUNBURST])
    expect(maskPresetForRecord(AREAS.id, SUNBURST.id)?.id).toBe(SUNBURST.id)

    readyOnly([])
    expect(maskPresetForRecord(AREAS.id, SUNBURST.id)).toBeNull()
  })

  it('keeps mask fields in the submit body and the server accepts a capable mask', () => {
    setMaskDraft(AREAS)

    const body = imageInputFromState(useImageGeneratorStore.getState())

    expect(body.maskPrimaryImageId).toBe(MASK_ID)
    expect(body.maskDoc?.areas).toHaveLength(1)
    expect(body.masks).toEqual([PNG])
    expect(body.maskMode?.transport).toBe('native-areas')
    expect(validateMaskInput({ preset: AREAS, input: body })).toBeNull()
  })

  it('keeps mask fields in the submit body and the server rejects an incapable model', () => {
    setMaskDraft(TEXT)

    const body = imageInputFromState(useImageGeneratorStore.getState())

    expect(body.maskPrimaryImageId).toBe(MASK_ID)
    expect(body.maskDoc?.areas).toHaveLength(1)
    expect(validateMaskInput({ preset: TEXT, input: body })).toBe(MASK_DISABLED_REASON)
  })
})

afterEach(() => {
  setRuntimeImagePresets([])
})

describe('mask model switch keeps the draft', () => {
  it('keeps every area and ref when the new model cannot take masks', () => {
    setMaskDraft(SUNBURST, 2, 2)

    useImageGeneratorStore.getState().setPreset(TEXT.id)

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe(MASK_ID)
    expect(state.maskDoc?.areas).toHaveLength(2)

    expect(
      state.maskDoc?.areas.map((area) => {
        return area.refId
      }),
    ).toEqual(['ref-1', 'ref-2'])

    expect(state.masks).toEqual([PNG])
  })

  it('restores the same areas when switching back', () => {
    setMaskDraft(SUNBURST, 2, 2)

    const store = useImageGeneratorStore.getState()

    store.setPreset(TEXT.id)
    store.setPreset(SUNBURST.id)

    expect(useImageGeneratorStore.getState().maskDoc?.areas).toHaveLength(2)
  })

  it('blocks a lower area-ref limit without trimming refs', () => {
    expect(imageCountBlockReason({ preset: SLOTS, refCount: 1, areaCount: 1 })).toContain(
      'Remove a reference or an area',
    )
  })

  it('keeps the doc through imageDraftForPreset on an incapable model', () => {
    const draft = {
      presetId: SUNBURST.id,
      prompt: 'a cat',
      count: 1,
      aspectRatio: SUNBURST.defaultAspectRatio,
      resolution: SUNBURST.defaultResolution,
      quality: null,
      background: null,
      complexity: null,
      references: [],
      seed: null,
      maskPrimaryImageId: MASK_ID,
      maskDoc: maskDocOf(2, 2),
      masks: [PNG],
    }

    const next = imageDraftForPreset(draft, TEXT)

    expect(next.maskPrimaryImageId).toBe(MASK_ID)
    expect(next.maskDoc?.areas).toHaveLength(2)
  })
})
