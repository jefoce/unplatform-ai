// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { useAreaRectDrag } from '@/features/tools/mask/use-area-rect-drag'

const RECT = { x: 0.2, y: 0.2, w: 0.2, h: 0.2 }

function paintedMask(): Uint8Array {
  const mask = new Uint8Array(4 * 4)

  mask[1 * 4 + 1] = 255
  mask[2 * 4 + 2] = 255

  return mask
}

interface FakeSurface {
  dataset: Record<string, string>
  setPointerCapture: (pointerId: number) => void
  hasPointerCapture: (pointerId: number) => boolean
  releasePointerCapture: (pointerId: number) => void
}

function surface(): FakeSurface {
  return {
    dataset: {},
    setPointerCapture: () => {},
    hasPointerCapture: () => {
      return true
    },
    releasePointerCapture: () => {},
  }
}

function pointerEvent(currentTarget: FakeSurface, x: number, y: number): unknown {
  return {
    currentTarget,
    clientX: x,
    clientY: y,
    pointerId: 1,
    button: 0,
    stopPropagation: () => {},
  }
}

function layerRef(): RefObject<HTMLDivElement | null> {
  return {
    current: {
      parentElement: {
        getBoundingClientRect: () => {
          return { width: 100, height: 100 }
        },
      },
    },
  } as unknown as RefObject<HTMLDivElement | null>
}

describe('rect area drag', () => {
  it('moves the box live and commits the area only on release', () => {
    const onUpdateRect = vi.fn()
    const onSelect = vi.fn()
    const onOutline = vi.fn()

    const { result } = renderHook(() => {
      return useAreaRectDrag({
        area: {
          id: 'area-one',
          shape: 'rect',
          rect: RECT,
          mask: paintedMask(),
          refId: null,
          refVersionId: null,
        },
        width: 4,
        height: 4,
        layerRef: layerRef(),
        onSelect,
        onUpdateRect,
        onOutline,
      })
    })

    const target = surface()

    act(() => {
      result.current.onPointerDown(pointerEvent(target, 10, 10) as ReactPointerEvent<HTMLElement>)
    })

    expect(onSelect).toHaveBeenCalledWith('area-one')
    expect(onUpdateRect).not.toHaveBeenCalled()
    expect(onOutline).toHaveBeenLastCalledWith({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })

    act(() => {
      for (let step = 1; step <= 4; step += 1) {
        result.current.onPointerMove(
          pointerEvent(target, 10 + step * 5, 10 + step * 5) as ReactPointerEvent<HTMLDivElement>,
        )
      }
    })

    expect(onUpdateRect).not.toHaveBeenCalled()
    expect(result.current.liveRect).not.toBeNull()
    expect(onOutline).toHaveBeenCalledTimes(1)

    act(() => {
      result.current.onPointerUp(pointerEvent(target, 30, 30) as ReactPointerEvent<HTMLDivElement>)
    })

    expect(onUpdateRect).toHaveBeenCalledTimes(1)
    expect(result.current.liveRect).toBeNull()
    expect(onOutline).toHaveBeenLastCalledWith(null)
  })
})
