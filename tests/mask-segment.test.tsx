// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { modelMissingError } from '@/core/tools/tool-types'
import { useMaskSegment } from '@/features/tools/mask/use-mask-segment'
import type { MaskEditorTarget } from '@/features/tools/mask/use-mask-target'
import { segmentTool } from '@/lib/api/tools'

vi.mock('@/lib/api/tools', () => {
  return {
    segmentTool: vi.fn(),
    availableTools: vi.fn(async () => {
      return []
    }),
  }
})

vi.mock('@/features/tools/mask/mask-raster', () => {
  return { loadMaskBytes: vi.fn() }
})

const download = vi.hoisted(() => {
  return {
    isDialogOpen: false,
    isDownloading: false,
    models: [],
    check: vi.fn((params: { onReady: () => void }) => {
      params.onReady()
    }),
    openFor: vi.fn(),
    close: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
  }
})

vi.mock('@/features/tools/use-tool-model-download', () => {
  return {
    useToolModelDownload: () => {
      return download
    },
  }
})

const target: MaskEditorTarget = {
  recordId: 'record-one',
  uploadId: null,
  versionId: 'version-one',
  src: '/api/media/images/source.png',
  mode: 'mask',
  width: 8,
  height: 4,
  hasAlpha: false,
  maskRefs: [],
  backdropRef: 'edits/record-one/version-one',
  label: 'saved output',
}

const mask = new Uint8Array(32).fill(7)

async function loadMaskMock(): Promise<void> {
  const raster = await import('@/features/tools/mask/mask-raster')

  vi.mocked(raster.loadMaskBytes).mockResolvedValue(mask)
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('mask segment', () => {
  it('sends positive and negative points and applies the returned mask', async () => {
    await loadMaskMock()

    vi.mocked(segmentTool).mockResolvedValue({
      mask: 'data:image/png;base64,AA==',
      score: 0.8,
    })

    const onMask = vi.fn()

    const { result } = renderHook(() => {
      return useMaskSegment({
        target,
        width: target.width,
        height: target.height,
        activeKey: 'accent',
        onMask,
      })
    })

    await act(async () => {
      result.current.onPoint({ x: 1, y: 2, label: 1 })
    })

    expect(segmentTool).toHaveBeenLastCalledWith({
      source: { recordKind: 'image', recordId: 'record-one', outputId: 'version-one' },
      inputs: { points: [{ x: 1, y: 2, label: 1 }] },
    })

    expect(onMask).toHaveBeenLastCalledWith(mask)

    await act(async () => {
      result.current.onPoint({ x: 3, y: 4, label: 0 })
    })

    expect(segmentTool).toHaveBeenLastCalledWith({
      source: { recordKind: 'image', recordId: 'record-one', outputId: 'version-one' },
      inputs: {
        points: [
          { x: 1, y: 2, label: 1 },
          { x: 3, y: 4, label: 0 },
        ],
      },
    })
  })

  it('sends a drag box with the current points', async () => {
    await loadMaskMock()

    vi.mocked(segmentTool).mockResolvedValue({
      mask: 'data:image/png;base64,AA==',
      score: 0.8,
    })

    const { result } = renderHook(() => {
      return useMaskSegment({
        target,
        width: target.width,
        height: target.height,
        activeKey: 'accent',
        onMask: vi.fn(),
      })
    })

    await act(async () => {
      result.current.onPoint({ x: 1, y: 2, label: 1 })
    })

    await act(async () => {
      result.current.onBox({ x1: 1, y1: 2, x2: 3, y2: 4 })
    })

    expect(segmentTool).toHaveBeenLastCalledWith({
      source: { recordKind: 'image', recordId: 'record-one', outputId: 'version-one' },
      inputs: {
        points: [{ x: 1, y: 2, label: 1 }],
        box: { x1: 1, y1: 2, x2: 3, y2: 4 },
      },
    })
  })
})

describe('mask segment model missing', () => {
  it('opens the model dialog and retries after the pack arrives', async () => {
    await loadMaskMock()
    vi.mocked(segmentTool).mockRejectedValueOnce(new Error(modelMissingError('sam2-tiny')))

    vi.mocked(segmentTool).mockResolvedValue({
      mask: 'data:image/png;base64,AA==',
      score: 0.8,
    })

    const onMask = vi.fn()

    const { result } = renderHook(() => {
      return useMaskSegment({
        target,
        width: target.width,
        height: target.height,
        activeKey: 'accent',
        onMask,
      })
    })

    await act(async () => {
      result.current.onPoint({ x: 1, y: 2, label: 1 })
    })

    expect(download.openFor).toHaveBeenCalledWith(['sam2-tiny'], expect.any(Function))
    expect(onMask).not.toHaveBeenCalled()

    const retry = vi.mocked(download.openFor).mock.calls[0]?.[1]

    await act(async () => {
      retry?.()
    })

    expect(onMask).toHaveBeenCalledWith(mask)
  })
})
