'use client'

import { type RefObject, useState } from 'react'
import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { toastError } from '@/lib/notify'
import type { DragPoint } from '@/ui/pointer-drag-controller'
import { usePointerDragActive, usePointerDropTarget } from '@/ui/use-pointer-drag'

import type { StageBox } from './mask-stage-box'

export interface MaskDropRefParams {
  item: UploadItem
  fractionX: number
  fractionY: number
  areaId: string | null
}

interface StageDropParams {
  areaRef: RefObject<HTMLDivElement | null>
  box: StageBox | null
  width: number
  height: number
  findAreaAt: (fractionX: number, fractionY: number) => string | null
  onDropRef: (params: MaskDropRefParams) => void
}

export interface StageDropState {
  ghost: GhostRect | null
  isDragging: boolean
}

interface ImagePoint {
  x: number
  y: number
}

interface GhostRect {
  left: number
  top: number
  width: number
  height: number
}

interface FractionParams {
  point: DragPoint
  area: HTMLDivElement
  box: StageBox
}

interface GhostOfParams {
  fractionX: number
  fractionY: number
  width: number
  height: number
  box: StageBox
}

function clampFraction(fraction: number): number {
  return Math.min(1, Math.max(0, fraction))
}

function pointerFraction(params: FractionParams): ImagePoint {
  const { point, area, box } = params
  const rect = area.getBoundingClientRect()

  return {
    x: clampFraction((point.x - rect.left - box.left) / box.width),
    y: clampFraction((point.y - rect.top - box.top) / box.height),
  }
}

function ghostOf(params: GhostOfParams): GhostRect {
  const { fractionX, fractionY, width, height, box } = params
  // The dragged ref carries no size, so its ghost is square.
  const fractionWidth = 0.25
  const fractionHeight = (0.25 * width) / height

  return {
    left: fractionX * box.width - (fractionWidth * box.width) / 2,
    top: fractionY * box.height - (fractionHeight * box.height) / 2,
    width: fractionWidth * box.width,
    height: fractionHeight * box.height,
  }
}

/**
 * Rect ghost while a media drag hovers the stage and the drop that creates an area.
 */
export function useStageDrop(params: StageDropParams): StageDropState {
  const { areaRef, box, width, height, findAreaAt, onDropRef } = params
  const [ghost, setGhost] = useState<GhostRect | null>(null)
  const isDragging = usePointerDragActive()

  const handleHover = (payload: unknown, point: DragPoint): void => {
    const area = areaRef.current

    if (!isMediaDragPayload(payload) || isNil(area) || isNil(box)) {
      return
    }

    const fraction = pointerFraction({ point, area, box })

    setGhost(ghostOf({ fractionX: fraction.x, fractionY: fraction.y, width, height, box }))
  }

  const handleLeave = (): void => {
    setGhost(null)
  }

  const handleDrop = (payload: unknown, point: DragPoint): void => {
    const area = areaRef.current

    setGhost(null)

    if (!isMediaDragPayload(payload) || isNil(area) || isNil(box)) {
      return
    }

    const fraction = pointerFraction({ point, area, box })

    const run = async () => {
      try {
        const item = await resolveMediaDrag(payload)

        if (!isNil(item)) {
          onDropRef({
            item,
            fractionX: fraction.x,
            fractionY: fraction.y,
            areaId: findAreaAt(fraction.x, fraction.y),
          })
        }
      } catch (error) {
        toastError(error, 'Could not add this reference')
      }
    }

    void run()
  }

  usePointerDropTarget({
    ref: areaRef,
    accepts: isMediaDragPayload,
    onHover: handleHover,
    onLeave: handleLeave,
    onDrop: handleDrop,
  })

  return { ghost, isDragging }
}
