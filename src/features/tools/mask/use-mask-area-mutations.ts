'use client'

import { type RefObject, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import { blankMask } from '@/core/tools/mask/masks'

import { clampRect, maskBoundingRect, rectMask, transformMaskRect } from './mask-area-geometry'
import { type MaskAreaItem, maskOfArea, nextMaskOf, updateArea } from './mask-area-model'
import type { MaskHistoryState } from './use-mask-history'

interface UseMaskAreaMutationsParams {
  areas: MaskAreaItem[]
  setAreas: (updater: (current: MaskAreaItem[]) => MaskAreaItem[]) => void
  activeId: string | null
  setActiveId: (id: string | null) => void
  history: MaskHistoryState
  width: number
  height: number
  load: (mask: Uint8Array) => void
}

export interface MaskAreaMutations {
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onDeleteArea: (id: string) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
}

interface NextRectMaskParams {
  source: Uint8Array | null
  from: MaskAreaRect
  to: MaskAreaRect
  width: number
  height: number
}

function nextRectMask(params: NextRectMaskParams): Uint8Array {
  const { source, from, to, width, height } = params

  if (isNil(source)) {
    return rectMask({ rect: to, width, height })
  }

  return transformMaskRect({ mask: source, width, height, from, to })
}

interface UpdateRectParams {
  areasRef: RefObject<MaskAreaItem[]>
  activeId: string | null
  historyMask: Uint8Array | null
  width: number
  height: number
  id: string
  rect: MaskAreaRect
  setAreas: (updater: (current: MaskAreaItem[]) => MaskAreaItem[]) => void
  load: (mask: Uint8Array) => void
}

interface SourceOfParams {
  id: string
  activeId: string | null
  historyMask: Uint8Array | null
  area: MaskAreaItem
  width: number
  height: number
}

function sourceOf(params: SourceOfParams): Uint8Array | null {
  const { id, activeId, historyMask, area, width, height } = params

  if (id === activeId) {
    return historyMask
  }

  return maskOfArea({ area, width, height })
}

function updateRectOf(params: UpdateRectParams): void {
  const { areasRef, activeId, historyMask, width, height, id, rect, setAreas, load } = params
  const next = clampRect(rect)

  const area = areasRef.current.find((entry) => {
    return entry.id === id
  })

  if (isNil(area)) {
    return
  }

  const source = sourceOf({ id, activeId, historyMask, area, width, height })

  const mask = nextRectMask({
    source,
    from: area.rect ?? next,
    to: next,
    width,
    height,
  })

  setAreas((current) => {
    return updateArea({ areas: current, id, patch: { rect: next, mask } })
  })

  if (id === activeId) {
    load(mask)
  }
}

/**
 * Rect resize, delete and shape changes for the area list.
 */
export function useMaskAreaMutations(params: UseMaskAreaMutationsParams): MaskAreaMutations {
  const { areas, setAreas, activeId, setActiveId, history, width, height, load } = params
  const areasRef = useRef(areas)

  useEffect(() => {
    areasRef.current = areas
  }, [areas])

  const onUpdateRect = (id: string, rect: MaskAreaRect) => {
    updateRectOf({
      areasRef,
      activeId,
      historyMask: history.mask,
      width,
      height,
      id,
      rect,
      setAreas,
      load,
    })
  }

  const onDeleteArea = (id: string) => {
    const current = areasRef.current

    const remaining = current.filter((area) => {
      return area.id !== id
    })

    if (remaining.length === current.length) {
      return
    }

    areasRef.current = remaining

    setAreas(() => {
      return remaining
    })

    if (
      remaining.some((area) => {
        return area.id === activeId
      })
    ) {
      return
    }

    setActiveId(remaining[0]?.id ?? null)
    load(nextMaskOf({ area: remaining[0], width, height }))
  }

  const onSetShape = (id: string, shape: MaskAreaShape) => {
    const area = areas.find((entry) => {
      return entry.id === id
    })

    if (isNil(area) || area.shape === shape) {
      return
    }

    const source = id === activeId ? history.mask : area.mask

    if (shape === 'brush') {
      const mask = source ?? blankMask(width, height)

      setAreas((current) => {
        return updateArea({ areas: current, id, patch: { shape, rect: null, mask } })
      })

      if (id === activeId) {
        load(mask)
      }

      return
    }

    let rect: MaskAreaRect | null = null

    if (!isNil(source)) {
      rect = maskBoundingRect({ mask: source, width, height })
    }

    if (isNil(rect)) {
      return
    }

    const mask = rectMask({ rect, width, height })

    setAreas((current) => {
      return updateArea({ areas: current, id, patch: { shape, rect, mask } })
    })

    if (id === activeId) {
      load(mask)
    }
  }

  return { onUpdateRect, onDeleteArea, onSetShape }
}
