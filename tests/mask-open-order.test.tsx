// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { useToolMode } from '@/features/tools/use-tool-mode'

import { imageItem } from './helpers/image-details-fixture'

afterEach(() => {
  useHistoryViewerStore.setState({ selectedId: null })
  vi.restoreAllMocks()
})

describe('Tools mask open order', () => {
  it('closes the history viewer before it opens the mask editor', () => {
    const item = imageItem()
    const calls: string[] = []

    useHistoryViewerStore.setState({ selectedId: item.id })

    vi.spyOn(useHistoryViewerStore.getState(), 'close').mockImplementation(() => {
      calls.push('close')
    })

    vi.spyOn(useMaskEditorStore.getState(), 'open').mockImplementation(() => {
      calls.push('open')
    })

    const { result } = renderHook(() => {
      return useToolMode({ item, firstMatting: null, onReset: () => {} })
    })

    result.current.onSelectMask()

    expect(calls).toEqual(['close', 'open'])
  })
})
