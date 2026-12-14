// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { useImageGeneratorStore } from '@/features/image-generator/store'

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
      refVersionId: null,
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

const MASKS = ['data:image/png;base64,aaa', 'data:image/png;base64,bbb']

describe('restore a run mask draft', () => {
  beforeEach(() => {
    useImageGeneratorStore.setState({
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
    })

    const state = useImageGeneratorStore.getState()

    expect(state.maskDoc).toEqual(DOC)
    expect(state.masks).toEqual(MASKS)
    expect(state.maskPrimaryImageId).toBe('primary-1')
    expect(state.maskSourceRecordId).toBe('record-1')
    expect(state.maskDoc?.primaryVersionId).toBe('version-2')
    expect(state.maskDoc?.areas[0]?.refId).toBe('ref-1')
    expect(state.maskDoc?.areas[0]?.prompt).toBe('Human eyes')
    expect(state.uploadsById['ref-1']).toEqual(REF)
  })
})
