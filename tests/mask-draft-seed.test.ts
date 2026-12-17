import { beforeEach, describe, expect, it } from 'vitest'

import { MASK_DRAFT_SCHEMA_VERSION, type MaskArea, type MaskDoc } from '@/core/mask/areas'
import { DEFAULT_IMAGE_PRESET_ID } from '@/core/presets/image'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { areasFromMasks } from '@/features/tools/mask/mask-area-model'

const MASK_FILE = 'mask-1.png'
const STALE_REF = 'ref-1'

function areaWithoutRef(): MaskArea {
  return {
    id: 'area-1',
    shape: 'brush',
    rect: null,
    maskFile: MASK_FILE,
    refId: null,
    refVersionId: null,
    createdAt: 'now',
  }
}

function docWithArea(area: MaskArea): MaskDoc {
  return {
    schemaVersion: MASK_DRAFT_SCHEMA_VERSION,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: [area],
  }
}

function staleRegions(): void {
  useMaskRegionsStore.setState({
    regions: [{ index: 1, maskId: MASK_FILE, refIds: [STALE_REF] }],
  })
}

describe('mask draft seed', () => {
  beforeEach(() => {
    staleRegions()
  })

  it('keeps a stored area without a reference when a stale region link remains', () => {
    const areas = areasFromMasks({
      masks: [new Uint8Array(4)],
      width: 2,
      height: 2,
      sourceAreas: [areaWithoutRef()],
    })

    expect(areas[0]?.refId).toBeNull()
  })

  it('writes the applied regions back to the draft seed', () => {
    useImageGeneratorStore.setState({
      presetId: DEFAULT_IMAGE_PRESET_ID,
      maskPrimaryImageId: 'primary',
      maskDoc: docWithArea(areaWithoutRef()),
      masks: [MASK_FILE],
    })

    useImageGeneratorStore.getState().setMasks({
      masks: [MASK_FILE],
      files: [MASK_FILE],
      refs: [],
    })

    expect(useMaskRegionsStore.getState().regions).toEqual([
      { index: 1, maskId: MASK_FILE, refIds: [] },
    ])
  })
})
