'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { isNil } from 'lodash-es'

import { carriesMedia } from '@/features/shared/drag-media'
import { useEditorDragStore } from '@/features/shared/editor-open-store'

interface WindowDropOverlayProps {
  isDragging: boolean
  hint: string
}

/**
 * Full-window drop target, shown while files are dragged over the app.
 * Hidden while an editor paints its own drop targets.
 */
export function WindowDropOverlay(props: WindowDropOverlayProps) {
  const { hint, isDragging } = props

  const isEditorOpen = useEditorDragStore((state) => {
    return state.isEditorOpen
  })

  const isEditorDragging = useEditorDragStore((state) => {
    return state.isDragging
  })

  useEffect(() => {
    if (!isEditorOpen) {
      return
    }

    const setDragging = useEditorDragStore.getState().setDragging

    const handleDragOver = (event: DragEvent) => {
      if (!carriesMedia(event.dataTransfer?.types ?? [])) {
        return
      }

      event.preventDefault()
      setDragging(true)
    }

    const handleDragLeave = (event: DragEvent) => {
      if (isNil(event.relatedTarget)) {
        setDragging(false)
      }
    }

    const handleDrop = () => {
      setDragging(false)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDragging(false)
      }
    }

    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('dragleave', handleDragLeave)
    window.addEventListener('drop', handleDrop)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('dragleave', handleDragLeave)
      window.removeEventListener('drop', handleDrop)
      window.removeEventListener('keydown', handleKeyDown)
      setDragging(false)
    }
  }, [isEditorOpen])

  if (isEditorOpen || !(isDragging || isEditorDragging) || typeof document === 'undefined') {
    return null
  }

  return createPortal(
    <div
      aria-hidden
      className="pointer-events-auto fixed inset-0 flex flex-col items-center justify-center gap-2 border-4 border-accent/60 bg-page/80 text-center"
      style={{ zIndex: 'var(--z-drop)' }}
    >
      <span className="text-base font-medium text-fg">Drop to add</span>
      <span className="text-sm font-medium text-fg-2">{hint}</span>
    </div>,
    document.body,
  )
}
