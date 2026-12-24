// @vitest-environment jsdom
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PixelSize } from '@/core/media/geometry'
import type { UpscaleResultSize } from '@/core/tools/upscale/result-size'
import { useBatchTools } from '@/features/history/selection/use-batch-tools'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { UpscaleSummary } from '@/features/tools/UpscaleSummary'
import type { ImageGridItem } from '@/lib/feed/history-item'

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
    outdated: false,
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
  useImageToolModeStore.getState().exit()
})

function resultSize(
  width: number,
  height: number,
  cappedFrom: PixelSize | null = null,
): UpscaleResultSize {
  return { width, height, cappedFrom }
}

describe('upscale summary', () => {
  it('draws no run progress in the panel', () => {
    render(<UpscaleSummary resultSizes={[]} priceUsd={null} />)

    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows the exact saved size', () => {
    render(<UpscaleSummary resultSizes={[resultSize(5120, 5120)]} priceUsd={null} />)

    expect(screen.getByText('Result 5120 × 5120')).toBeDefined()
  })

  it('names the uncapped size when the cap shrinks it', () => {
    render(
      <UpscaleSummary
        resultSizes={[resultSize(4096, 4096, { width: 5120, height: 5120 })]}
        priceUsd={null}
      />,
    )

    expect(screen.getByText('Result 4096 × 4096 (capped from 5120 × 5120)')).toBeDefined()
  })

  it('collapses different sizes into Mixed sizes with each in the tooltip', () => {
    render(
      <UpscaleSummary
        resultSizes={[resultSize(2560, 2560), resultSize(5120, 5120)]}
        priceUsd={null}
      />,
    )

    const label = screen.getByText('Mixed sizes')

    expect(label.getAttribute('title')).toBe('Result 2560 × 2560, Result 5120 × 5120')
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
    useImageToolModeStore.getState().enter('upscale')

    const { result } = renderHook(() => {
      return useBatchTools(mixedImageItems())
    })

    expect(result.current.canReference).toBe(false)
    expect(result.current.referenceReason).toBe('Clear the tool input to add references')
  })
})
