import { describe, expect, it, vi } from 'vitest'

import type { EditStack } from '@/core/schemas/edit-stack'
import type { UploadItem } from '@/core/schemas/upload-item'
import { openMediaPicker } from '@/features/media-picker/picker/store'
import {
  generationsFor,
  openToolInputPicker,
} from '@/features/media-picker/tool-input/tool-input-picker'
import { getEditStack } from '@/lib/api/edits'

vi.mock('@/features/media-picker/picker/store', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()

  return { ...actual, openMediaPicker: vi.fn() }
})

vi.mock('@/features/media-picker/picker/anchors', () => {
  return {
    pickerAnchor: () => {
      return null
    },
  }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
})

const STACK: EditStack = {
  recordId: 'record-1',
  coverId: 'cover-2',
  versions: [],
}

const UPLOAD: UploadItem = {
  id: 'upload-1',
  source: 'file',
  kind: 'image',
  mime: 'image/png',
  ext: 'png',
  originalName: 'source.png',
  sizeBytes: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
}

function lastOptions() {
  return vi.mocked(openMediaPicker).mock.calls.at(-1)?.[0]
}

function lastPick() {
  const options = lastOptions()

  if (options?.mode.kind !== 'pick') {
    throw new Error('The picker is not in pick mode')
  }

  return options.mode.onPick
}

describe('generationsFor', () => {
  it('shows only the media kind a tool input asks for', () => {
    expect(generationsFor('image')).toBe('image')
    expect(generationsFor('video')).toBe('video')
    expect(generationsFor('audio')).toBe('both')
  })
})

describe('tool input picker', () => {
  it('asks the picker for the tool media kind only', () => {
    const onPick = vi.fn()

    openToolInputPicker({ mediaKind: 'video', anchorKey: 'references', onPick })

    expect(lastOptions()?.kinds).toEqual(['video'])
  })

  it('freezes the cover version when the picked output has none', async () => {
    vi.mocked(getEditStack).mockResolvedValue(STACK)
    const onPick = vi.fn()

    openToolInputPicker({ mediaKind: 'image', anchorKey: 'references', onPick })

    lastOptions()?.output?.onPick?.({
      recordId: 'record-1',
      outputId: null,
      recordKind: 'image',
      favorite: false,
    })

    await vi.waitFor(() => {
      expect(onPick).toHaveBeenCalled()
    })

    expect(onPick.mock.calls[0]?.[0]?.versionId).toBe('cover-2')
  })

  it('keeps an explicit picked version without reading the stack', () => {
    const onPick = vi.fn()

    openToolInputPicker({ mediaKind: 'image', anchorKey: 'references', onPick })

    lastOptions()?.output?.onPick?.({
      recordId: 'record-1',
      outputId: null,
      recordKind: 'image',
      favorite: false,
      versionId: 'version-3',
    })

    expect(onPick.mock.calls[0]?.[0]?.versionId).toBe('version-3')
    expect(getEditStack).not.toHaveBeenCalled()
  })

  it('turns a linked upload into a version of its source record', async () => {
    const onPick = vi.fn()

    openToolInputPicker({ mediaKind: 'image', anchorKey: 'references', onPick })
    lastPick()({ ...UPLOAD, sourceRecordId: 'record-1', refVersionId: 'version-4' })

    await vi.waitFor(() => {
      expect(onPick).toHaveBeenCalled()
    })

    expect(onPick.mock.calls[0]?.[0]).toEqual({
      source: { recordKind: 'image', recordId: 'record-1', outputId: 'version-4' },
      title: 'Saved image',
      mediaKind: 'image',
      recordId: 'record-1',
      versionId: 'version-4',
    })
  })

  it('keeps a plain upload as a new item', async () => {
    const onPick = vi.fn()

    openToolInputPicker({ mediaKind: 'image', anchorKey: 'references', onPick })
    lastPick()(UPLOAD)

    await vi.waitFor(() => {
      expect(onPick).toHaveBeenCalled()
    })

    expect(onPick.mock.calls[0]?.[0]).toEqual({
      source: { uploadId: 'upload-1' },
      title: 'Saved image',
      mediaKind: 'image',
      recordId: null,
      versionId: null,
    })
  })
})
