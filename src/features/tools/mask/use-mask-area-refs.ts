'use client'

import { rewriteRefAreaPrompts } from '@/core/mask/area-body'
import type { MaskTransport } from '@/core/mask/transport'

import {
  type MaskAreaItem,
  type MaskRefReplaceParams,
  nextMaskOf,
  refRectOf,
} from './mask-area-model'

interface UseMaskAreaRefsParams {
  areas: MaskAreaItem[]
  activeId: string | null
  width: number
  height: number
  setAreas: (update: (current: MaskAreaItem[]) => MaskAreaItem[]) => void
  setActiveId: (id: string | null) => void
  load: (mask: Uint8Array) => void
  transport: MaskTransport
  labelTemplate: string
}

export interface MaskAreaRefActions {
  onAssignRef: (id: string, refId: string | null) => void
  onUnassignRef: (refId: string) => void
  onRemoveReference: (refId: string) => void
  onRemoveRef: (refId: string) => void
  onSetVersion: (id: string, versionId: string | null) => void
  onReplaceRef: (params: MaskRefReplaceParams) => void
}

interface AreasClearedOfRefParams {
  areas: MaskAreaItem[]
  refId: string
}

/**
 * Unlinks one ref from every area, leaving the mask layer in place.
 */
function areasClearedOfRef(params: AreasClearedOfRefParams): MaskAreaItem[] {
  const { areas, refId } = params

  return areas.map((area) => {
    if (area.refId !== refId) {
      return area
    }

    return { ...area, refId: null, refVersionId: null }
  })
}

/**
 * Reference links owned by each area.
 */
export function useMaskAreaRefs(params: UseMaskAreaRefsParams): MaskAreaRefActions {
  const { areas, activeId, width, height, setAreas, setActiveId, load, transport, labelTemplate } =
    params

  const rewrite = (oldAreas: MaskAreaItem[], newAreas: MaskAreaItem[]): MaskAreaItem[] => {
    return rewriteRefAreaPrompts({ oldAreas, newAreas, transport, labelTemplate })
  }

  const onAssignRef = (id: string, refId: string | null) => {
    setAreas((current) => {
      return current.map((area) => {
        if (area.id !== id) {
          return area
        }

        const rect = refRectOf({ rect: area.rect, mask: area.mask, width, height })

        return { ...area, shape: 'rect', rect, refId, refVersionId: refId }
      })
    })
  }

  const handleClearRef = (refId: string) => {
    setAreas((current) => {
      return rewrite(current, areasClearedOfRef({ areas: current, refId }))
    })
  }

  const onRemoveRef = (refId: string) => {
    const current = areas

    const kept = current.filter((area) => {
      return area.refId !== refId
    })

    const remaining = rewrite(current, kept)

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
      const replaced = current.map((area) => {
        if (area.refId !== refId) {
          return area
        }

        return { ...area, refId: nextRefId, refVersionId: versionId }
      })

      return rewrite(current, replaced)
    })
  }

  return {
    onAssignRef,
    onUnassignRef: handleClearRef,
    onRemoveReference: handleClearRef,
    onRemoveRef,
    onSetVersion,
    onReplaceRef,
  }
}
