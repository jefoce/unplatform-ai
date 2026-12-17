// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { openUseMask } from '@/features/generator/generate/open-use-mask'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useToolModeStore } from '@/features/image-generator/tool-mode-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { clearUseMaskRequest, useUseMaskRequestStore } from '@/features/shared/use-mask-request'
import { type MaskEditorRequest, useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { useToolMode } from '@/features/tools/use-tool-mode'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { imageItem } from './helpers/image-details-fixture'

const VIEWED_VERSION = 'version-2'

afterEach(() => {
  useHistoryViewerStore.setState({ selectedId: null })
  useToolModeStore.getState().exit()
  clearUseMaskRequest()
  vi.restoreAllMocks()
})

describe('Tools mask open order', () => {
  it('queues the Tools mask pick for the studio shell', () => {
    const item = imageItem()

    const { result } = renderHook(() => {
      return useToolMode({ item })
    })

    result.current.onSelectTool('mask')

    expect(useUseMaskRequestStore.getState().request?.item.id).toBe(item.id)
  })

  it('closes the history viewer before it opens the mask editor', async () => {
    const item = imageItem()
    const calls: string[] = []
    const opened: MaskEditorRequest[] = []

    useImageGeneratorStore.getState().setPreset(SEEDREAM_5_FLASH.id)
    useHistoryViewerStore.setState({ selectedId: item.id })

    vi.spyOn(useHistoryViewerStore.getState(), 'close').mockImplementation(() => {
      calls.push('close')
    })

    vi.spyOn(useMaskEditorStore.getState(), 'open').mockImplementation((request) => {
      calls.push('open')
      opened.push(request)
    })

    await openUseMask({ item, versionId: VIEWED_VERSION })

    expect(calls).toEqual(['close', 'open'])
    expect(opened[0]?.versionId).toBe(VIEWED_VERSION)
  })
})
