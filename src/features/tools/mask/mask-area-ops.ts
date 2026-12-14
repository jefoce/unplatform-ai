import { type RefObject } from 'react'
import { isNil } from 'lodash-es'

import { rewriteRefAreaPrompts } from '@/core/mask/area-body'
import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { MaskTransport } from '@/core/mask/transport'
import { blankMask } from '@/core/tools/mask/masks'

import { maskBoundingRect, type MaskPoint, rectMask, transformMaskRect } from './mask-area-geometry'
import { type MaskAreaItem, maskOfArea, nextMaskOf, updateArea } from './mask-area-model'

type SetAreas = (updater: (current: MaskAreaItem[]) => MaskAreaItem[]) => void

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

interface UpdateRectParams {
  areasRef: RefObject<MaskAreaItem[]>
  activeId: string | null
  historyMask: Uint8Array | null
  width: number
  height: number
  id: string
  rect: MaskAreaRect
  setAreas: SetAreas
  load: (mask: Uint8Array) => void
}

export function updateRectOf(params: UpdateRectParams): void {
  const { areasRef, activeId, historyMask, width, height, id, rect, setAreas, load } = params
  const next = rect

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

interface MoveAreaParams {
  areasRef: RefObject<MaskAreaItem[]>
  activeId: string | null
  historyMask: Uint8Array | null
  width: number
  height: number
  id: string
  shift: MaskPoint
  setAreas: SetAreas
  load: (mask: Uint8Array) => void
}

export function moveAreaOf(params: MoveAreaParams): void {
  const { areasRef, activeId, historyMask, width, height, id, shift, setAreas, load } = params

  if (shift.x === 0 && shift.y === 0) {
    return
  }

  const area = areasRef.current.find((entry) => {
    return entry.id === id
  })

  if (isNil(area)) {
    return
  }

  const source = sourceOf({ id, activeId, historyMask, area, width, height })

  if (isNil(source)) {
    return
  }

  const mask = transformMaskRect({
    mask: source,
    width,
    height,
    from: { x: 0, y: 0, w: 1, h: 1 },
    to: { x: shift.x, y: shift.y, w: 1, h: 1 },
  })

  setAreas((current) => {
    return updateArea({ areas: current, id, patch: { mask } })
  })

  if (id === activeId) {
    load(mask)
  }
}

interface DeleteAreaParams {
  areasRef: RefObject<MaskAreaItem[]>
  activeId: string | null
  width: number
  height: number
  id: string
  setAreas: SetAreas
  setActiveId: (id: string | null) => void
  load: (mask: Uint8Array) => void
  transport: MaskTransport
  labelTemplate: string
}

export function deleteAreaOf(params: DeleteAreaParams): void {
  const {
    areasRef,
    activeId,
    width,
    height,
    id,
    setAreas,
    setActiveId,
    load,
    transport,
    labelTemplate,
  } = params

  const current = areasRef.current

  const kept = current.filter((area) => {
    return area.id !== id
  })

  if (kept.length === current.length) {
    return
  }

  const remaining = rewriteRefAreaPrompts({
    oldAreas: current,
    newAreas: kept,
    transport,
    labelTemplate,
  })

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

interface SetShapeParams {
  areas: MaskAreaItem[]
  id: string
  shape: MaskAreaShape
  activeId: string | null
  historyMask: Uint8Array | null
  width: number
  height: number
  setAreas: SetAreas
  load: (mask: Uint8Array) => void
}

export function setShapeOf(params: SetShapeParams): void {
  const { areas, id, shape, activeId, historyMask, width, height, setAreas, load } = params

  const area = areas.find((entry) => {
    return entry.id === id
  })

  if (isNil(area) || area.shape === shape) {
    return
  }

  const source = id === activeId ? historyMask : area.mask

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
