'use client'

import { type DragEvent, useState } from 'react'

import { traceDrag } from '@/features/media-picker/drag-trace'
import { carriesMedia } from '@/features/shared/drag-media'
import { useEditorDragStore } from '@/features/shared/editor-open-store'

interface UseEditorDropTargetParams {
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void
  onDragLeave?: (event: DragEvent<HTMLDivElement>) => void
  onDrop?: (event: DragEvent<HTMLDivElement>) => void
}

export interface EditorDropTargetState {
  isDragging: boolean
  isOver: boolean
  handleDragEnter: (event: DragEvent<HTMLDivElement>) => void
  handleDragOver: (event: DragEvent<HTMLDivElement>) => void
  handleDragLeave: (event: DragEvent<HTMLDivElement>) => void
  handleDrop: (event: DragEvent<HTMLDivElement>) => void
}

/**
 * Drag state for one editor drop target.
 * Only a file or in-app media drag lights it up.
 */
export function useEditorDropTarget(params: UseEditorDropTargetParams): EditorDropTargetState {
  const [isOver, setIsOver] = useState(false)

  const isDragging = useEditorDragStore((state) => {
    return state.isDragging
  })

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    traceDrag('dragenter', event.dataTransfer)

    if (carriesMedia(event.dataTransfer.types)) {
      event.preventDefault()
      setIsOver(true)
    }
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    traceDrag('dragover', event.dataTransfer)
    params.onDragOver?.(event)

    if (carriesMedia(event.dataTransfer.types)) {
      event.preventDefault()
      setIsOver(true)
    }
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    params.onDragLeave?.(event)
    setIsOver(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    traceDrag('drop', event.dataTransfer)
    params.onDrop?.(event)
    setIsOver(false)
  }

  return { isDragging, isOver, handleDragEnter, handleDragOver, handleDragLeave, handleDrop }
}
