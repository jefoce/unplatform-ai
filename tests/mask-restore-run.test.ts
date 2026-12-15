// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { DEFAULT_IMAGE_PRESET_ID } from '@/core/presets/image'
import type { ImageMaskMode } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { imageInputFromState } from '@/features/image-generator/image-submit-input'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

function upload(id: string): UploadItem {
  return {
    id,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: 'png',
    originalName: `${id}.png`,
    sizeBytes: 1024,
    width: 1568,
    height: 672,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

const REF = upload('ref-1')
const PRIMARY = upload('primary-1')

const DOC: MaskDoc = {
  schemaVersion: 2,
  primaryImageId: 'primary-1',
  primaryVersionId: 'version-2',
  areas: [
    {
      id: 'area-1',
      shape: 'rect',
      rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
      maskFile: 'mask-1',
      refId: 'ref-1',
      refVersionId: 'version-ref-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      prompt: 'Human eyes',
    },
    {
      id: 'area-2',
      shape: 'brush',
      rect: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 },
      maskFile: 'mask-2',
      refId: null,
      refVersionId: null,
      createdAt: '2026-01-01T00:00:01.000Z',
    },
  ],
}

const MASKS = [
  `data:image/png;base64,${Buffer.from([255, 255, 0, 0]).toString('base64')}`,
  `data:image/png;base64,${Buffer.from([0, 128, 64, 32]).toString('base64')}`,
]

const RUN_MASK_MODE: ImageMaskMode = {
  regions: [
    { index: 1, maskId: 'mask-1', refIds: ['ref-1'] },
    { index: 2, maskId: 'mask-2', refIds: [] },
  ],
  transport: 'guide',
  feather: 3,
}

describe('restore a run mask draft', () => {
  beforeEach(() => {
    useImageGeneratorStore.setState({
      presetId: DEFAULT_IMAGE_PRESET_ID,
      maskDoc: null,
      masks: [],
      maskPrimaryImageId: null,
      maskSourceRecordId: null,
      prompt: '',
    })
  })

  it('keeps the areas, refs, text, masks and source version of the run', () => {
    useImageGeneratorStore.getState().restoreMask({
      doc: DOC,
      primaryImageId: 'primary-1',
      sourceRecordId: 'record-1',
      prompt: 'Edit the eyes',
      masks: MASKS,
      uploads: [REF, PRIMARY],
      maskMode: RUN_MASK_MODE,
    })

    const state = useImageGeneratorStore.getState()
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.imageDraft) ?? 'null')
    const area = state.maskDoc?.areas[0] ?? null
    const body = imageInputFromState(state)

    expect(state).toMatchObject({
      maskDoc: DOC,
      masks: MASKS,
      maskMode: RUN_MASK_MODE,
      maskPrimaryImageId: 'primary-1',
      maskSourceRecordId: 'record-1',
    })

    expect(state.maskDoc).toMatchObject({ primaryVersionId: 'version-2' })

    expect(area).toMatchObject({
      refId: 'ref-1',
      refVersionId: 'version-ref-1',
      prompt: 'Human eyes',
    })

    expect(state.uploadsById['ref-1']).toEqual(REF)

    expect(stored?.state).toMatchObject({
      maskDoc: DOC,
      masks: MASKS,
      maskSourceRecordId: 'record-1',
      maskMode: RUN_MASK_MODE,
    })

    expect(body).toMatchObject({
      maskDoc: DOC,
      masks: MASKS,
      maskSourceRecordId: 'record-1',
      maskMode: RUN_MASK_MODE,
    })
  })

  it('keeps the restored feather value on the next submit', () => {
    useImageGeneratorStore.getState().restoreMask({
      doc: DOC,
      primaryImageId: 'primary-1',
      sourceRecordId: 'record-1',
      prompt: 'Edit the eyes',
      masks: MASKS,
      uploads: [REF, PRIMARY],
      maskMode: { ...RUN_MASK_MODE, feather: 2 },
    })

    const body = imageInputFromState(useImageGeneratorStore.getState())

    expect(body.maskMode?.feather).toBe(2)
  })
})
