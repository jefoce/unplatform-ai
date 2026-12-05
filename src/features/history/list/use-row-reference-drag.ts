'use client'

import { historyDragPayload, type PointerDragPayload } from '@/features/shared/pointer-drag-payload'
import type { VideoGridItem } from '@/lib/feed/output-items'
import { usePointerDrag } from '@/ui/use-pointer-drag'

import { MEDIA_ASPECT } from './feed-layout'

interface UseRowReferenceDragParams {
  item: VideoGridItem
  isCompleted: boolean
  poster?: string
  mediaWidth: number
}

interface GhostSize {
  width: number
  height: number
}

/**
 * Pointer drag for one list row, pinned to its viewed version.
 * The ghost keeps the full media size when the drag starts on the small grip.
 */
export function useRowReferenceDrag(params: UseRowReferenceDragParams) {
  const { item, isCompleted, poster, mediaWidth } = params

  let payload: PointerDragPayload | null = null

  if (isCompleted) {
    payload = historyDragPayload(item)
  }

  let ghostSize: GhostSize | undefined

  if (mediaWidth > 0) {
    ghostSize = { width: mediaWidth, height: mediaWidth / MEDIA_ASPECT }
  }

  return usePointerDrag({ payload, ghostSrc: poster, ghostSize })
}
