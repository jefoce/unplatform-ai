// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { openToolPanel } from '@/features/tools/open-tool-panel'
import { useToolPanelRequestStore } from '@/features/tools/tool-panel-request'
import { useToolMode } from '@/features/tools/use-tool-mode'

import { item } from './helpers/history'

describe('openToolPanel', () => {
  beforeEach(() => {
    useToolPanelRequestStore.getState().clear()
    useHistoryVersionStore.getState().clear()
    useHistoryViewerStore.setState({ selectedId: null })
  })

  it('opens the requested tool for the item and the viewer on its id', async () => {
    const video = item('record-1')

    openToolPanel({
      itemId: video.id,
      kind: video.recordKind,
      recordId: video.recordId,
      versionId: null,
      tool: 'smooth_motion',
    })

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(useHistoryViewerStore.getState().selectedId).toBe(video.id)

    const { result } = renderHook(() => {
      return useToolMode({ item: video })
    })

    expect(result.current.isOpen).toBe(true)
    expect(result.current.mode).toBe('smooth_motion')
  })
})
