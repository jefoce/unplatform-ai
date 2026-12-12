// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'

afterEach(() => {
  useHistoryViewerStore.getState().close()
  useHistoryVersionStore.getState().clear()
})

describe('open at version selection', () => {
  it('selects the feed item that owns the clicked card', () => {
    applyOpenRecordAtVersion({
      recordId: 'record-a',
      versionId: 'run-a',
      kind: 'image',
      selectedId: 'output-a',
    })

    expect(useHistoryViewerStore.getState().selectedId).toBe('output-a')

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-a',
      versionId: 'run-a',
    })
  })

  it('falls back to the record id when the caller has no feed item', () => {
    applyOpenRecordAtVersion({ recordId: 'record-b', versionId: 'v2', kind: 'image' })

    expect(useHistoryViewerStore.getState().selectedId).toBe('record-b')
  })
})
