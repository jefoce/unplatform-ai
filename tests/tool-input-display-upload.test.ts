import { describe, expect, it } from 'vitest'

import { uploadDisplayOf } from '@/features/media-picker/tool-input/tool-input-display-values'

describe('upload tool input display', () => {
  it('describes a plain upload for the clean up and blur editors', () => {
    const display = uploadDisplayOf({
      input: {
        source: { uploadId: 'upload-1' },
        title: 'Saved image',
        mediaKind: 'image',
        recordId: null,
        versionId: null,
      },
      source: { uploadId: 'upload-1' },
      stack: null,
      upload: {
        id: 'upload-1',
        source: 'file',
        kind: 'image',
        mime: 'image/png',
        ext: '.png',
        originalName: 'saved.png',
        sizeBytes: 12,
        width: 640,
        height: 480,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    })

    expect(display.imageItem).toBeNull()

    expect(display.upload).toEqual({
      uploadId: 'upload-1',
      src: '/api/media/uploads/upload-1',
      width: 640,
      height: 480,
      hasAlpha: true,
    })
  })
})
