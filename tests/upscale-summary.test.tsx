// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBatchTools } from '@/features/history/selection/use-batch-tools'
import { useToolModeStore } from '@/features/image-generator/tool-mode-store'
import { UpscaleSummary } from '@/features/tools/upscale-summary'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { mixedImageItems } from './helpers/image-history'

vi.mock('@/features/tools/use-tool-sources', () => {
  const source = {
    role: 'upscale',
    engine: 'builtin',
    provider: null,
    endpointId: null,
    modelId: 'realesrgan',
    title: 'Upscale',
    kind: 'image',
    maskMax: 0,
    tier: null,
    installed: true,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }

  return {
    useToolSources: () => {
      return { upscaleSources: [source] }
    },
  }
})

function savedAndFailed(): ImageGridItem[] {
  return mixedImageItems().filter((item) => {
    return item.output?.id === 'saved-id' || item.output?.id === 'failed-id'
  })
}

beforeEach(() => {
  window.history.replaceState({}, '', '/?tab=image')
})

afterEach(() => {
  cleanup()
  window.history.replaceState({}, '', '/')
  useToolModeStore.getState().exit()
})

describe('upscale summary', () => {
  it('draws no run progress in the panel', () => {
    render(<UpscaleSummary resultSize={null} priceUsd={null} />)

    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('batch upscale targets', () => {
  it('keeps the saved image and stays enabled when another image failed', () => {
    const items = savedAndFailed()

    expect(items).toHaveLength(2)

    const { result } = renderHook(() => {
      return useBatchTools(items)
    })

    expect(result.current.upscaleItems).toHaveLength(1)
    expect(result.current.upscaleItems[0]?.output?.id).toBe('saved-id')
    expect(result.current.canUpscale).toBe(true)
  })
})

describe('batch reference gate', () => {
  it('blocks reference while a tool media input is active', () => {
    useToolModeStore.getState().enter('upscale')

    const { result } = renderHook(() => {
      return useBatchTools(mixedImageItems())
    })

    expect(result.current.canReference).toBe(false)
    expect(result.current.referenceReason).toBe('Clear the tool input to add references')
  })
})
