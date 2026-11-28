'use client'

import type { MaskAreaItem, MaskRefReplaceParams } from './mask-area-model'

interface UseMaskAreaRefsParams {
  setAreas: (update: (current: MaskAreaItem[]) => MaskAreaItem[]) => void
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
  const { setAreas } = params

  const onAssignRef = (id: string, refId: string | null) => {
    setAreas((current) => {
      return current.map((area) => {
        if (area.id !== id) {
          return area
        }

        return { ...area, refId, refVersionId: refId }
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
    setAreas((current) => {
      return current.filter((area) => {
        return area.refId !== refId
      })
    })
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
