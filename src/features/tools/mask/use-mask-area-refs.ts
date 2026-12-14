'use client'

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
  isPromptReset: boolean
}

/**
 * Unlinks one ref from every area. A reset also drops the area's text, so a
 * no-reference area shows the default placeholder again.
 */
function areasClearedOfRef(params: AreasClearedOfRefParams): MaskAreaItem[] {
  const { areas, refId, isPromptReset } = params

  return areas.map((area) => {
    if (area.refId !== refId) {
      return area
    }

    if (isPromptReset) {
      return { ...area, prompt: undefined, refId: null, refVersionId: null }
    }

    return { ...area, refId: null, refVersionId: null }
  })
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

        const rect = refRectOf({ rect: area.rect, mask: area.mask, width, height })

        return { ...area, shape: 'rect', rect, refId, refVersionId: refId }
      })
    })
  }

  const onUnassignRef = (refId: string) => {
    setAreas((current) => {
      return areasClearedOfRef({ areas: current, refId, isPromptReset: false })
    })
  }

  const onRemoveReference = (refId: string) => {
    setAreas((current) => {
      return areasClearedOfRef({ areas: current, refId, isPromptReset: true })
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

  return {
    onAssignRef,
    onUnassignRef,
    onRemoveReference,
    onRemoveRef,
    onSetVersion,
    onReplaceRef,
  }
}
