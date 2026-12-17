// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { describe, expect, it, vi } from 'vitest'

import type { MaskAreaRect } from '@/core/mask/areas'
import type { MaskAreaItem } from '@/features/tools/mask/mask-area-model'
import { useAreaBrushDrag } from '@/features/tools/mask/use-area-brush-drag'
import { useAreaRectDrag } from '@/features/tools/mask/use-area-rect-drag'

const RECT = { x: 0.2, y: 0.2, w: 0.2, h: 0.2 }

function paintedMask(): Uint8Array {
  const mask = new Uint8Array(4 * 4)

  mask[1 * 4 + 1] = 255
  mask[2 * 4 + 2] = 255

  return mask
}

const AREA: MaskAreaItem = {
  id: 'area-one',
  shape: 'rect',
  rect: RECT,
  mask: paintedMask(),
  refId: null,
  refVersionId: null,
  prompt: '',
}

interface FakeSurface {
  dataset: Record<string, string | undefined>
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

function pointerEvent(
  currentTarget: FakeSurface | HTMLButtonElement,
  x: number,
  y: number,
): unknown {
  return {
    currentTarget,
    clientX: x,
    clientY: y,
    pointerId: 1,
    button: 0,
    stopPropagation: () => {},
  }
}

function layerRef(size: { width: number; height: number }): RefObject<HTMLDivElement | null> {
  return {
    current: {
      parentElement: {
        getBoundingClientRect: () => {
          return size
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
        area: AREA,
        width: 4,
        height: 4,
        layerRef: layerRef({ width: 100, height: 100 }),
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

  it('maps the drag against the box size at move time', () => {
    const onUpdateRect = vi.fn<(id: string, rect: MaskAreaRect) => void>()
    const size = { width: 100, height: 100 }

    const { result } = renderHook(() => {
      return useAreaRectDrag({
        area: AREA,
        width: 4,
        height: 4,
        layerRef: layerRef(size),
        onSelect: vi.fn(),
        onUpdateRect,
        onOutline: vi.fn(),
      })
    })

    const target = surface()

    act(() => {
      result.current.onPointerDown(pointerEvent(target, 10, 10) as ReactPointerEvent<HTMLElement>)
    })

    size.width = 200

    act(() => {
      result.current.onPointerMove(
        pointerEvent(target, 30, 10) as ReactPointerEvent<HTMLDivElement>,
      )

      result.current.onPointerUp(pointerEvent(target, 30, 10) as ReactPointerEvent<HTMLDivElement>)
    })

    expect(onUpdateRect).toHaveBeenCalledTimes(1)

    const rect = onUpdateRect.mock.calls[0]?.[1]

    expect(rect?.x).toBeCloseTo(0.3)
    expect(rect?.w).toBe(0.2)
  })
})

interface BrushSurface {
  badge: HTMLButtonElement
  size: { width: number; height: number }
}

function brushSurface(): BrushSurface {
  const box = document.createElement('div')

  box.dataset.maskImageBox = ''

  const size = { width: 100, height: 100 }

  box.getBoundingClientRect = () => {
    return {
      ...size,
      left: 0,
      top: 0,
      right: size.width,
      bottom: size.height,
      x: 0,
      y: 0,
      toJSON: () => {
        return {}
      },
    }
  }

  const badge = document.createElement('button')

  badge.setPointerCapture = () => {}

  badge.hasPointerCapture = () => {
    return true
  }

  badge.releasePointerCapture = () => {}

  box.appendChild(badge)
  document.body.appendChild(box)

  return { badge, size }
}

describe('brush area drag', () => {
  it('maps the drag against the box size at move time', () => {
    const onMoveArea = vi.fn()
    const { badge, size } = brushSurface()

    const { result } = renderHook(() => {
      return useAreaBrushDrag({
        areaId: 'area-one',
        mask: paintedMask(),
        rect: RECT,
        width: 4,
        height: 4,
        onSelect: vi.fn(),
        onMoveArea,
        onOutline: vi.fn(),
      })
    })

    act(() => {
      result.current.onPointerDown(
        pointerEvent(badge, 10, 10) as ReactPointerEvent<HTMLButtonElement>,
      )
    })

    size.width = 200

    act(() => {
      result.current.onPointerMove(
        pointerEvent(badge, 30, 10) as ReactPointerEvent<HTMLButtonElement>,
      )

      result.current.onPointerUp(
        pointerEvent(badge, 30, 10) as ReactPointerEvent<HTMLButtonElement>,
      )
    })

    expect(onMoveArea).toHaveBeenCalledWith('area-one', { x: 0.1, y: 0 })
  })
})
