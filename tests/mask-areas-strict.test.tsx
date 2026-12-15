// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskArea } from '@/core/mask/areas'
import { useMaskAreasBase } from '@/features/tools/mask/use-mask-areas-base'
import { useMaskHistory } from '@/features/tools/mask/use-mask-history'
import type { MaskEditorTarget } from '@/features/tools/mask/use-mask-target'

const mocks = vi.hoisted(() => {
  return {
    loadMaskBytes: vi.fn(),
  }
})

vi.mock('@/features/tools/mask/mask-raster', () => {
  return { loadMaskBytes: mocks.loadMaskBytes }
})

const SIZE = { width: 2, height: 2 }
const MASK = new Uint8Array([255, 0, 64, 255])

const AREA: MaskArea = {
  id: 'area-1',
  shape: 'brush',
  rect: null,
  maskFile: 'mask-1',
  refId: null,
  refVersionId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const TARGET: MaskEditorTarget = {
  recordId: null,
  uploadId: 'upload-1',
  versionId: null,
  src: '/api/media/upload-1',
  width: SIZE.width,
  height: SIZE.height,
  hasAlpha: false,
  maskRefs: ['/api/thumbs/mask-1'],
  maskAreas: [AREA],
  refs: [],
  backdropRef: 'uploads/upload-1',
  label: 'mask primary',
  mode: 'mask',
}

beforeEach(() => {
  mocks.loadMaskBytes.mockReset()
})

describe('mask area loading in StrictMode', () => {
  it('loads the areas once and becomes ready after the StrictMode remount', async () => {
    let onResolve: ((mask: Uint8Array) => void) | null = null

    mocks.loadMaskBytes.mockImplementation(() => {
      return new Promise<Uint8Array>((resolve) => {
        onResolve = resolve
      })
    })

    const { result } = renderHook(
      () => {
        const history = useMaskHistory(SIZE)

        return useMaskAreasBase({ target: TARGET, size: SIZE, history })
      },
      { wrapper: StrictMode },
    )

    expect(mocks.loadMaskBytes).toHaveBeenCalledTimes(1)
    expect(result.current.isReady).toBe(false)

    await act(async () => {
      onResolve?.(MASK)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(result.current.isReady).toBe(true)
    expect(result.current.areas).toHaveLength(1)
    expect(Array.from(result.current.masks[0] ?? [])).toEqual(Array.from(MASK))
    expect(mocks.loadMaskBytes).toHaveBeenCalledTimes(1)
  })
})
