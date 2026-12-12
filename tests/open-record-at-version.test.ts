// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'
import { openRecordAtVersion, registerOpenRecordAtVersion } from '@/lib/open-record-at-version'

afterEach(() => {
  useHistoryVersionStore.getState().clear()
  useHistoryViewerStore.getState().close()
})

describe('open record at version', () => {
  it('sets the viewer record and the viewed version', () => {
    applyOpenRecordAtVersion({ recordId: 'record-9', versionId: 'v3', kind: 'image' })

    expect(useHistoryViewerStore.getState().selectedId).toBe('record-9')
    expect(useHistoryViewerStore.getState().selectedKind).toBe('image')

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-9',
      versionId: 'v3',
    })
  })

  it('calls every registered viewer and stops after unregister', () => {
    const handler = vi.fn()

    const unregister = registerOpenRecordAtVersion(handler)

    openRecordAtVersion({ recordId: 'record-9', versionId: 'v3', kind: 'video' })

    expect(handler).toHaveBeenCalledWith({ recordId: 'record-9', versionId: 'v3', kind: 'video' })

    unregister()
    handler.mockClear()
    openRecordAtVersion({ recordId: 'record-9', versionId: 'v3', kind: 'video' })

    expect(handler).not.toHaveBeenCalled()
  })
})
