'use client'

import { useCallback, useState } from 'react'
import {
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { isEqual, isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { dragStartSize, moveOrder } from '@/features/generator/references/drag-order'

import { maskRefIdsOf } from './mask-doc'
import { useImageGeneratorStore } from './store'

/**
 * Drag state and live reorder handler for the image reference chips.
 */
export function useImageReferencesDnd() {
  const [activeId, setActiveId] = useState<string | null>(null)
  const [activeSize, setActiveSize] = useState<PixelSize | null>(null)
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null)

  const isMaskMode = useImageGeneratorStore((state) => {
    return !isNil(state.maskPrimaryImageId)
  })

  const storedReferences = useImageGeneratorStore((state) => {
    return state.references
  })

  const maskDoc = useImageGeneratorStore((state) => {
    return state.maskDoc
  })

  let references = storedReferences

  if (isMaskMode) {
    references = maskRefIdsOf(maskDoc)
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const order = previewOrder ?? references

  const handleDragStart = useCallback((event: DragStartEvent): void => {
    setActiveId(String(event.active.id))
    setActiveSize(dragStartSize(event))
    setPreviewOrder(null)
  }, [])

  const handleDragCancel = useCallback((): void => {
    setActiveId(null)
    setActiveSize(null)
    setPreviewOrder(null)
  }, [])

  const handleDragOver = useCallback(
    (event: DragOverEvent): void => {
      const { active, over } = event

      if (isNil(over) || active.id === over.id) {
        return
      }

      setPreviewOrder((current) => {
        const orderNow = current ?? references
        const next = moveOrder({ orderNow, activeId: String(active.id), overId: over.id })

        if (isEqual(next, orderNow)) {
          return current
        }

        return next
      })
    },
    [references],
  )

  const handleDragEnd = useCallback(
    (event: DragEndEvent): void => {
      const { active, over } = event
      const orderNow = previewOrder ?? references

      setPreviewOrder(null)
      setActiveId(null)
      setActiveSize(null)

      const final = moveOrder({ orderNow, activeId: String(active.id), overId: over?.id })

      if (isEqual(final, references)) {
        return
      }

      if (isMaskMode) {
        useImageGeneratorStore.getState().moveMaskRefs(final)

        return
      }

      useImageGeneratorStore.setState({ references: final })
    },
    [isMaskMode, previewOrder, references],
  )

  return {
    activeId,
    activeSize,
    order,
    sensors,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
  }
}
