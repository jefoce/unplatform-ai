// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { viewerCloser } from '@/features/viewers/close-viewers'

describe('viewerCloser', () => {
  it('closes only the viewer the action started from', () => {
    useHistoryViewerStore.getState().open('first')
    const close = viewerCloser()

    useHistoryViewerStore.getState().navigate('second')

    expect(close()).toBe(false)
    expect(useHistoryViewerStore.getState().selectedId).toBe('second')
    expect(viewerCloser()()).toBe(true)
    expect(useHistoryViewerStore.getState().selectedId).toBeNull()
  })
})
