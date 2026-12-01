import { describe, expect, it, vi } from 'vitest'

import type { EditStack } from '@/core/schemas/edit-stack'
import { generationsFor, openToolInputPicker } from '@/features/image-generator/tool-input-picker'
import { openMediaPicker } from '@/features/media-picker/picker/store'
import { getEditStack } from '@/lib/api/edits'

vi.mock('@/features/media-picker/picker/store', () => {
  return { openMediaPicker: vi.fn() }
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

function lastOptions() {
  return vi.mocked(openMediaPicker).mock.calls.at(-1)?.[0]
}

describe('generationsFor', () => {
  it('shows only the media kind a tool input asks for', () => {
    expect(generationsFor('image')).toBe('image')
    expect(generationsFor('video')).toBe('video')
    expect(generationsFor('audio')).toBe('both')
  })
})

describe('tool input picker', () => {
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
})
