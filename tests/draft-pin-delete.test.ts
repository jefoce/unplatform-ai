// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useImageGeneratorStore } from '@/features/image-generator/store'

const mocks = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })

  return {
    toast,
    fetchUploadsByIds: vi.fn(),
    pinUpload: vi.fn(),
  }
})

vi.mock('sonner', () => {
  return { toast: mocks.toast }
})

vi.mock('@/lib/api/generations', () => {
  return { fetchUploadsByIds: mocks.fetchUploadsByIds }
})

vi.mock('@/lib/api/uploads', () => {
  return { pinUpload: mocks.pinUpload }
})

const { pinDraftLinksForDelete } = await import('@/features/history/actions/pin-draft-links')

function linkedUpload(
  id: string,
  recordId: string,
  refVersionId: string | null = null,
): UploadItem {
  return {
    id,
    source: 'link',
    kind: 'image',
    mime: 'image/png',
    ext: '.png',
    originalName: `${id}.png`,
    target: `/tmp/${id}.png`,
    linkMode: 'symlink',
    sourceRecordId: recordId,
    refVersionId,
    sizeBytes: 4,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

function standalone(item: UploadItem): UploadItem {
  const {
    target: _target,
    linkMode: _linkMode,
    sourceRecordId: _record,
    refVersionId: _version,
    ...rest
  } = item

  return { ...rest, source: 'file' }
}

const ONE = '11111111-1111-4111-8111-111111111111'
const TWO = '22222222-2222-4222-8222-222222222222'
const THREE = '33333333-3333-4333-8333-333333333333'
const OTHER = '44444444-4444-4444-8444-444444444444'
const RECORD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

beforeEach(() => {
  mocks.toast.mockClear()
  mocks.toast.success.mockClear()
  mocks.fetchUploadsByIds.mockReset()
  mocks.pinUpload.mockReset()

  useGeneratorStore.setState({
    frames: { start: ONE, end: null },
    references: [TWO, ONE],
    uploadsById: {},
  })

  useImageGeneratorStore.setState({
    references: [THREE],
    maskPrimaryImageId: ONE,
    maskDoc: null,
    masks: [],
    uploadsById: {},
  })
})

describe('pinning linked references before a delete', () => {
  it('pins each draft link to the deleted record once and shows one toast', async () => {
    const uploads = [
      linkedUpload(ONE, RECORD),
      linkedUpload(TWO, RECORD),
      linkedUpload(THREE, RECORD, 'begone-version'),
      linkedUpload(OTHER, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
    ]

    mocks.fetchUploadsByIds.mockResolvedValue(uploads)

    const byId = new Map(
      uploads.map((entry) => {
        return [entry.id, entry]
      }),
    )

    mocks.pinUpload.mockImplementation(async (id: string) => {
      const item = byId.get(id)

      return item ? standalone(item) : null
    })

    const count = await pinDraftLinksForDelete({ recordId: RECORD, versionId: 'begone-version' })

    expect(count).toBe(3)
    expect(mocks.pinUpload).toHaveBeenCalledTimes(3)

    expect(
      mocks.pinUpload.mock.calls.map((call) => {
        return call[0]
      }),
    ).toEqual([ONE, TWO, THREE])

    expect(mocks.toast.success).toHaveBeenCalledTimes(1)
    expect(mocks.toast.success.mock.calls[0]?.[0]).toMatch(/Pinned 3 references/)
    expect(useGeneratorStore.getState().references).toEqual([TWO, ONE])
    expect(useImageGeneratorStore.getState().references).toEqual([THREE])
  })
})
