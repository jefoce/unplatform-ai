'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isEqual, isNil } from 'lodash-es'

import { moveOrder } from './move-order'
import type { ReferenceReorder } from './reference-reorder'

interface UseReferenceReorderParams {
  references: string[]
  commit: (order: string[]) => void
}

/**
 * Live preview order and pointer reorder handlers for one reference row.
 */
export function useReferenceReorder(params: UseReferenceReorderParams): ReferenceReorder {
  const { references, commit } = params
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const previewRef = useRef<string[] | null>(null)

  useEffect(() => {
    previewRef.current = previewOrder
  }, [previewOrder])

  const start = useCallback((id: string) => {
    setActiveId(id)
    setPreviewOrder(null)
  }, [])

  const hover = useCallback(
    (active: string, over: string) => {
      if (active === over) {
        return
      }

      setPreviewOrder((current) => {
        const orderNow = current ?? references
        const next = moveOrder({ orderNow, activeId: active, overId: over })

        if (isEqual(next, orderNow)) {
          return current
        }

        return next
      })
    },
    [references],
  )

  const drop = useCallback(() => {
    const current = previewRef.current

    setActiveId(null)
    setPreviewOrder(null)

    if (!isNil(current) && !isEqual(current, references)) {
      commit(current)
    }
  }, [commit, references])

  const cancel = useCallback(() => {
    setActiveId(null)
    setPreviewOrder(null)
  }, [])

  const moveBy = useCallback(
    (id: string, delta: number): number => {
      const from = references.indexOf(id)

      if (from < 0) {
        return -1
      }

      const to = Math.max(0, Math.min(references.length - 1, from + delta))

      if (to === from) {
        return from
      }

      const next = [...references]
      const moved = next[from]

      if (isNil(moved)) {
        return -1
      }

      next.splice(from, 1)
      next.splice(to, 0, moved)
      setActiveId(null)
      setPreviewOrder(null)
      commit(next)

      return to
    },
    [commit, references],
  )

  const order = previewOrder ?? references

  return useMemo(() => {
    return { order, activeId, start, hover, drop, cancel, moveBy }
  }, [order, activeId, start, hover, drop, cancel, moveBy])
}
