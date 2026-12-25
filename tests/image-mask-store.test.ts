import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import type { UploadItem } from '@/core/schemas/upload-item'
import { clearImageDraft } from '@/features/image-generator/clear-image-draft'
import { imageInputFromState } from '@/features/image-generator/image-submit-input'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import { GEMINI_25_FLASH_IMAGE } from '../src/core/presets/image/gemini/gemini-2.5-flash-image'
import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    migrateMaskDraft: (value: unknown) => {
      return value as MaskDoc | null
    },
    maskAreaNumber: () => {
      return 1
    },
    maskRefUsages: (doc: MaskDoc) => {
      const counts = new Map<string, number>()

      for (const area of doc.areas) {
        if (area.refId !== null) {
          counts.set(area.refId, (counts.get(area.refId) ?? 0) + 1)
        }
      }

      return [...counts].map(([refId, count]) => {
        return { refId, count }
      })
    },
  }
})

vi.mock('@/core/mask/prompt', () => {
  return {
    areaBodiesOf: () => {
      return new Map()
    },
    areaPromptLine: () => {
      return ''
    },
    buildMaskPrompt: ({ userText }: { userText: string }) => {
      return { prompt: userText, areaLines: [] }
    },
  }
})

function upload(id: string): UploadItem {
  return {
    id,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: 'png',
    originalName: `${id}.png`,
    sizeBytes: 1,
    createdAt: new Date(0).toISOString(),
  }
}

function maskDoc(primaryImageId: string, refIds: string[] = []): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId,
    primaryVersionId: null,
    areas: refIds.map((refId, index) => {
      return {
        id: `area-${String(index)}`,
        shape: 'brush' as const,
        rect: null,
        maskFile: `mask-${String(index)}`,
        refId,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      }
    }),
  }
}

beforeEach(() => {
  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    maskPrimaryImageId: null,
    maskDoc: null,
    uploadsById: {},
  })
})

describe('image mask state', () => {
  it('sets the primary and stores its upload', () => {
    const primary = upload('primary')

    useImageGeneratorStore.getState().setMaskPrimary(primary)

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe('primary')
    expect(state.maskDoc?.primaryImageId).toBe('primary')
    expect(state.uploadsById.primary).toEqual(primary)
  })

  it('caps extra refs at the reference cap minus the primary', () => {
    const items = Array.from({ length: 15 }, (_, index) => {
      return upload(`ref-${String(index)}`)
    })

    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs(items)

    const areas = useImageGeneratorStore.getState().maskDoc?.areas ?? []

    expect(areas).toHaveLength(12)
  })

  it('clears the primary and its extra refs in one action', () => {
    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs([upload('extra')])

    useImageGeneratorStore.getState().clearMask()

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBeNull()
    expect(state.maskDoc).toBeNull()
  })

  it('keeps the mask refs when the next preset has a smaller cap', () => {
    const items = Array.from({ length: 5 }, (_, index) => {
      return upload(`ref-${String(index)}`)
    })

    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs(items)
    useImageGeneratorStore.getState().setPreset(GEMINI_25_FLASH_IMAGE.id)

    const doc = useImageGeneratorStore.getState().maskDoc

    const refIds = new Set(
      (doc?.areas ?? []).flatMap((area) => {
        return area.refId === null ? [] : [area.refId]
      }),
    )

    // A switch keeps the whole doc, it never trims refs to the new cap.
    expect(refIds.size).toBe(5)
  })

  it('drops the primary and extra refs when the primary upload is missing', () => {
    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs([upload('extra')])

    useImageGeneratorStore.getState().dropMissingReferences(['primary'])

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBeNull()
    expect(state.maskDoc).toBeNull()
  })
})

describe('clear image draft', () => {
  it('clears the mask mode state and restores all of it on undo', () => {
    const regions: MaskRegion[] = [
      { index: 1, maskId: 'mask-1', refIds: ['extra'] },
      { index: 2, maskId: 'mask-2', refIds: [] },
    ]

    useMaskRegionsStore.setState({ regions })

    useImageGeneratorStore.setState({
      prompt: 'Area 1 (x): a fox',
      references: ['ref'],
      maskPrimaryImageId: 'primary',
      maskDoc: maskDoc('primary', ['extra', 'extra-2']),
      uploadsById: { primary: upload('primary') },
      masks: ['mask-1', 'mask-2'],
      maskSavedPrompt: 'a fox',
    })

    const { undo } = clearImageDraft()
    const cleared = useImageGeneratorStore.getState()

    expect(cleared.prompt).toBe('')
    expect(cleared.references).toEqual([])
    expect(cleared.maskPrimaryImageId).toBeNull()
    expect(cleared.maskSourceRecordId).toBeNull()
    expect(cleared.maskDoc).toBeNull()
    expect(cleared.masks).toEqual([])
    expect(cleared.maskSavedPrompt).toBeNull()
    expect(useMaskRegionsStore.getState().regions).toHaveLength(1)

    undo()
    const restored = useImageGeneratorStore.getState()

    expect(restored.prompt).toBe('Area 1 (x): a fox')
    expect(restored.references).toEqual(['ref'])
    expect(restored.maskPrimaryImageId).toBe('primary')
    expect(restored.maskDoc?.areas).toHaveLength(2)
    expect(restored.masks).toEqual(['mask-1', 'mask-2'])
    expect(restored.maskSavedPrompt).toBe('a fox')
    expect(useMaskRegionsStore.getState().regions).toEqual(regions)
  })
})

describe('image mask submit', () => {
  it('adds mask ids to the submit body for a capable model', () => {
    const body = imageInputFromState({
      presetId: SEEDREAM_5_FLASH.id,
      prompt: 'a fox',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      maskPrimaryImageId: 'primary',
      maskDoc: maskDoc('primary', ['extra']),
      seed: null,
    })

    expect(body.maskPrimaryImageId).toBe('primary')
    expect(body.maskRefIds).toEqual(['extra'])
    expect(body.maskDoc).toEqual(maskDoc('primary', ['extra']))
  })

  it('keeps the mask ids for an unknown model so the submit blocks', () => {
    const body = imageInputFromState({
      presetId: 'custom.unknown',
      prompt: 'a fox',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      maskPrimaryImageId: 'primary',
      maskDoc: maskDoc('primary', ['extra']),
      seed: null,
    })

    // The draft must reach the transport check so it never downgrades to a plain generation.
    expect(body.maskPrimaryImageId).toBe('primary')
    expect(body.maskRefIds).toEqual(['extra'])
  })
})
