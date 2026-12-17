import { describe, expect, it } from 'vitest'

import { DEFAULT_IMAGE_PRESET_ID } from '@/core/presets/image'
import type { UploadItem } from '@/core/schemas/upload-item'
import { imageInputFromState } from '@/features/image-generator/image-submit-input'
import { useImageGeneratorStore } from '@/features/image-generator/store'

function docWithMask() {
  return {
    schemaVersion: 2 as const,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: [
      {
        id: 'area-1',
        shape: 'brush' as const,
        rect: null,
        maskFile: 'mask-1.png',
        refId: null,
        refVersionId: null,
        createdAt: 'now',
      },
    ],
  }
}

describe('mask source record', () => {
  it('derives the source record from the picked primary upload', () => {
    const upload: UploadItem = {
      id: 'upload-1',
      source: 'file',
      kind: 'image',
      mime: 'image/png',
      ext: 'png',
      originalName: 'cut.png',
      sizeBytes: 1,
      createdAt: 'now',
      sourceRecordId: 'record-9',
    }

    useImageGeneratorStore.setState({
      presetId: DEFAULT_IMAGE_PRESET_ID,
      maskPrimaryImageId: upload.id,
      maskSourceRecordId: null,
      maskDoc: docWithMask(),
      masks: ['mask-1.png'],
      uploadsById: { [upload.id]: upload },
    })

    const body = imageInputFromState(useImageGeneratorStore.getState())

    expect(body.maskSourceRecordId).toBe('record-9')
  })
})
