import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { applyUploadPreview } from '@/server/tools/clean-up/apply-upload'
import type { CleanUpWorking } from '@/server/tools/clean-up/temp'

const mocks = vi.hoisted(() => {
  return {
    buildImage: vi.fn(),
    getUpload: vi.fn(),
  }
})

vi.mock('@/server/jobs/tool-item-image', () => {
  return { buildImage: mocks.buildImage }
})

vi.mock('@/server/repos/uploads', () => {
  return { getUpload: mocks.getUpload }
})

const UPLOAD_ID = 'upload-one'
const SESSION_ID = 'session-one'
const RESULT_PATH = '/tmp/result.png'

function uploadItem(): UploadItem {
  return {
    id: UPLOAD_ID,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: '.png',
    originalName: 'photo.png',
    sizeBytes: 128,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

function working(overrides: Partial<CleanUpWorking['session']> = {}): CleanUpWorking {
  return {
    sessionId: SESSION_ID,
    session: {
      recordId: '',
      sourceUploadId: UPLOAD_ID,
      parentVersionId: null,
      sourceRef: `uploads/${UPLOAD_ID}`,
      sourceWidth: 16,
      sourceHeight: 16,
      sourceHasAlpha: false,
      results: [],
      ...overrides,
    },
    result: {
      index: 0,
      file: RESULT_PATH,
      width: 16,
      height: 16,
      hasAlpha: false,
      ext: '.png',
    },
    file: RESULT_PATH,
  }
}

beforeEach(() => {
  mocks.buildImage
    .mockReset()
    .mockImplementation(async ({ record }: { record: { id: string } }) => {
      return { recordId: record.id, output: { index: 0, kind: 'image', file: 'images/new.png' } }
    })

  mocks.getUpload.mockReset().mockResolvedValue(uploadItem())
})

describe('clean up preview apply on an upload', () => {
  it('builds a new image item from the preview result', async () => {
    const response = await applyUploadPreview({ working: working(), engine: 'quality' })

    expect(mocks.getUpload).toHaveBeenCalledWith(UPLOAD_ID)

    const call = mocks.buildImage.mock.calls[0]?.[0]

    expect(call.record).toMatchObject({
      role: 'clean_up',
      engine: 'builtin',
      source: { uploadId: UPLOAD_ID },
      destination: 'new-item',
      inputs: { engine: 'quality', maskId: SESSION_ID },
    })

    expect(call.versions).toMatchObject({
      kind: 'image',
      upload: uploadItem(),
      resultPath: RESULT_PATH,
      result: { width: 16, height: 16, hasAlpha: false },
    })

    expect(call.versions.parent).toMatchObject({
      file: `uploads/${UPLOAD_ID}`,
      width: 16,
      height: 16,
    })

    expect(response).toEqual({ recordId: call.record.id })
  })

  it('rejects a session without an upload id', async () => {
    await expect(
      applyUploadPreview({ working: working({ sourceUploadId: null }), engine: 'fast' }),
    ).rejects.toThrow(/saved image/u)

    expect(mocks.buildImage).not.toHaveBeenCalled()
  })

  it('rejects when the upload is gone', async () => {
    mocks.getUpload.mockResolvedValueOnce(null)

    await expect(applyUploadPreview({ working: working(), engine: 'fast' })).rejects.toThrow(
      /Upload not found/u,
    )
  })
})
