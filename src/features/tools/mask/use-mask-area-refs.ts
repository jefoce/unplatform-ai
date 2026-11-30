'use client'

import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'

import { clampRect, maskBoundingRect } from './mask-area-geometry'
import { type MaskAreaItem, type MaskRefReplaceParams, nextMaskOf } from './mask-area-model'

interface RefBoxParams {
  area: MaskAreaItem
  width: number
  height: number
}

/**
 * Ref box for an area, its painted bounds or nothing.
 */
function refBoxOf(params: RefBoxParams): MaskAreaRect | null {
  const { area, width, height } = params

  if (!isNil(area.rect)) {
    return area.rect
  }

  if (!isNil(area.mask)) {
    return maskBoundingRect({ mask: area.mask, width, height })
  }

  return null
}

interface UseMaskAreaRefsParams {
  areas: MaskAreaItem[]
  activeId: string | null
  width: number
  height: number
  setAreas: (update: (current: MaskAreaItem[]) => MaskAreaItem[]) => void
  setActiveId: (id: string | null) => void
  load: (mask: Uint8Array) => void
}

export interface MaskAreaRefActions {
  onAssignRef: (id: string, refId: string | null) => void
  onUnassignRef: (refId: string) => void
  onRemoveRef: (refId: string) => void
  onSetVersion: (id: string, versionId: string | null) => void
  onReplaceRef: (params: MaskRefReplaceParams) => void
}

/**
 * Reference links owned by each area.
 */
export function useMaskAreaRefs(params: UseMaskAreaRefsParams): MaskAreaRefActions {
  const { areas, activeId, width, height, setAreas, setActiveId, load } = params

  const onAssignRef = (id: string, refId: string | null) => {
    setAreas((current) => {
      return current.map((area) => {
        if (area.id !== id) {
          return area
        }

        const rect =
          refBoxOf({ area, width, height }) ?? clampRect({ x: 0.375, y: 0.375, w: 0.25, h: 0.25 })

        return { ...area, shape: 'rect', rect, refId, refVersionId: refId }
      })
    })
  }

  const onUnassignRef = (refId: string) => {
    setAreas((current) => {
      return current.map((area) => {
        if (area.refId !== refId) {
          return area
        }

        return { ...area, refId: null, refVersionId: null }
      })
    })
  }

  const onRemoveRef = (refId: string) => {
    const current = areas

    const remaining = current.filter((area) => {
      return area.refId !== refId
    })

    setAreas(() => {
      return remaining
    })

    const isActiveRemoved = current.some((area) => {
      return area.id === activeId && area.refId === refId
    })

    if (!isActiveRemoved) {
      return
    }

    const next = remaining[0]

    setActiveId(next?.id ?? null)
    load(nextMaskOf({ area: next, width, height }))
  }

  const onSetVersion = (id: string, versionId: string | null) => {
    setAreas((current) => {
      return current.map((area) => {
        if (area.id !== id) {
          return area
        }

        return { ...area, refVersionId: versionId }
      })
    })
  }

  const onReplaceRef = (params: MaskRefReplaceParams) => {
    const { refId, nextRefId, versionId } = params

    setAreas((current) => {
      return current.map((area) => {
        if (area.refId !== refId) {
          return area
        }

        return { ...area, refId: nextRefId, refVersionId: versionId }
      })
    })
  }

  return { onAssignRef, onUnassignRef, onRemoveRef, onSetVersion, onReplaceRef }
}
