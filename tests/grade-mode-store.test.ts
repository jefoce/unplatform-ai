import { afterEach, describe, expect, it, vi } from 'vitest'

import { closeMediaPicker, openMediaPicker } from '@/features/media-picker/picker/store'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import {
  cancelGradeEditor,
  openGradeForInput,
  openGradeForItem,
  useGradeEditorStore,
} from '@/features/tools/grade/grade-editor-store'
import { videoItem } from '@/lib/feed/video-item'

import { record } from './helpers/history'

const ITEM = videoItem(record('00000000-0000-4000-8000-000000000601'))

vi.stubGlobal('document', { activeElement: null })
vi.stubGlobal('HTMLInputElement', class {})

afterEach(() => {
  useGradeEditorStore.getState().close()
  useHistoryViewerStore.getState().close()
  useHistoryVersionStore.getState().clear()
})

describe('grade mode', () => {
  it('opens the viewer of a History item at the version on show', () => {
    openGradeForItem(ITEM, 'version-2')

    expect(useHistoryViewerStore.getState().selectedId).toBe(ITEM.id)
    expect(useHistoryVersionStore.getState().viewed?.versionId).toBe('version-2')
    expect(useGradeEditorStore.getState().request).toMatchObject({ host: 'viewer', isVideo: true })
  })

  it('goes back to the normal view and keeps the viewer open', () => {
    openGradeForItem(ITEM, null)
    cancelGradeEditor()

    expect(useGradeEditorStore.getState().request).toBeNull()
    expect(useHistoryViewerStore.getState().selectedId).toBe(ITEM.id)
  })

  it('lets the editor ask before it leaves', () => {
    const cancel = vi.fn()

    openGradeForItem(ITEM, null)
    useGradeEditorStore.getState().setCancel(cancel)
    cancelGradeEditor()

    expect(cancel).toHaveBeenCalledOnce()
    expect(useGradeEditorStore.getState().request).not.toBeNull()
  })

  it('stays while the picker for a match is open over it', () => {
    const cancel = vi.fn()

    openGradeForItem(ITEM, null)
    useGradeEditorStore.getState().setCancel(cancel)

    openMediaPicker({
      openerKey: 'grade-match',
      kinds: ['image'],
      anchor: null,
      mode: { kind: 'pick', onPick: vi.fn() },
    })

    cancelGradeEditor()
    closeMediaPicker()

    expect(cancel).not.toHaveBeenCalled()
  })

  it('ends with its viewer', () => {
    openGradeForItem(ITEM, null)
    useHistoryViewerStore.getState().close()

    expect(useGradeEditorStore.getState().request).toBeNull()
  })

  it('stands alone for an upload', () => {
    openGradeForInput({
      source: { uploadId: 'upload' },
      title: 'Saved image',
      mediaKind: 'image',
      recordId: null,
      versionId: null,
    })

    expect(useGradeEditorStore.getState().request?.host).toBe('modal')
    expect(useHistoryViewerStore.getState().selectedId).toBeNull()
  })
})
