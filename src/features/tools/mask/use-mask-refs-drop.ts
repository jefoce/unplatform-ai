'use client'

import { isNil } from 'lodash-es'
import type { DragEvent, RefObject } from 'react'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { toastError } from '@/lib/notify'
import { usePointerDragActive, usePointerDropTarget } from '@/ui/use-pointer-drag'

import { useEditorDropTarget } from './use-editor-drop-target'

export interface MaskRefsDropParams {
  ref: RefObject<HTMLDivElement | null>
  onAddRef: (item: UploadItem) => void
}

export interface MaskRefsDropState {
  isActive: boolean
  isOver: boolean
  handleDragEnter: (event: DragEvent<HTMLDivElement>) => void
  handleDragOver: (event: DragEvent<HTMLDivElement>) => void
  handleDragLeave: (event: DragEvent<HTMLDivElement>) => void
  handleDrop: (event: DragEvent<HTMLDivElement>) => void
}

/**
 * Pointer media drop and native file highlight for the mask references row.
 */
export function useMaskRefsDropTarget(params: MaskRefsDropParams): MaskRefsDropState {
  const { ref, onAddRef } = params

  const handleMediaDrop = (payload: unknown): void => {
    if (!isMediaDragPayload(payload)) {
      return
    }

    resolveMediaDrag(payload)
      .then((item) => {
        if (!isNil(item)) {
          onAddRef(item)
        }
      })
      .catch((error) => {
        toastError(error, 'Could not add this reference')
      })
  }

  usePointerDropTarget({
    ref,
    accepts: isMediaDragPayload,
    onDrop: handleMediaDrop,
  })

  const fileTarget = useEditorDropTarget({})
  const isPointerDragging = usePointerDragActive()

  return {
    isActive: fileTarget.isDragging || isPointerDragging,
    isOver: fileTarget.isOver,
    handleDragEnter: fileTarget.handleDragEnter,
    handleDragOver: fileTarget.handleDragOver,
    handleDragLeave: fileTarget.handleDragLeave,
    handleDrop: fileTarget.handleDrop,
  }
}
