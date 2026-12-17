'use client'

import { type RefObject, useState } from 'react'
import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { toastError } from '@/lib/notify'
import type { DragPoint } from '@/ui/pointer-drag-controller'
import { usePointerDragActive, usePointerDropTarget } from '@/ui/use-pointer-drag'

import { type StageBox, stageTransformOf } from './mask-stage-box'
import { type StageFileDropState, useStageFileDrop } from './use-stage-file-drop'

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
  isFileDropEnabled: boolean
  findAreaAt: (fractionX: number, fractionY: number) => string | null
  onDropRef: (params: MaskDropRefParams) => void
}

export interface StageDropState extends StageFileDropState {
  ghost: GhostRect | null
  isDragging: boolean
}

interface ImagePoint {
  x: number
  y: number
}

export interface GhostRect {
  left: number
  top: number
  width: number
  height: number
}

interface FractionParams {
  point: DragPoint
  boxNode: HTMLElement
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

function boxNodeOf(area: HTMLDivElement | null): HTMLElement | null {
  return area?.querySelector<HTMLElement>('[data-mask-image-box]') ?? null
}

function pointerFraction(params: FractionParams): ImagePoint | null {
  const { point, boxNode } = params

  const fraction = stageTransformOf(boxNode.getBoundingClientRect()).toFraction({
    x: point.x,
    y: point.y,
  })

  if (isNil(fraction)) {
    return null
  }

  return { x: clampFraction(fraction.x), y: clampFraction(fraction.y) }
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
  const { areaRef, box, width, height, isFileDropEnabled, findAreaAt, onDropRef } = params
  const [ghost, setGhost] = useState<GhostRect | null>(null)
  const isDragging = usePointerDragActive()

  const fractionAt = (point: DragPoint): ImagePoint | null => {
    const boxNode = boxNodeOf(areaRef.current)

    if (isNil(boxNode) || isNil(box)) {
      return null
    }

    return pointerFraction({ point, boxNode })
  }

  const placeItems = (items: UploadItem[], fraction: ImagePoint): void => {
    for (const item of items) {
      onDropRef({
        item,
        fractionX: fraction.x,
        fractionY: fraction.y,
        areaId: findAreaAt(fraction.x, fraction.y),
      })
    }
  }

  const { handleFileDrop } = useStageFileDrop({
    areaRef,
    isFileDropEnabled,
    resolvePoint: fractionAt,
    placeItems,
  })

  const handleHover = (payload: unknown, point: DragPoint): void => {
    const boxNode = boxNodeOf(areaRef.current)

    if (!isMediaDragPayload(payload) || isNil(boxNode) || isNil(box)) {
      return
    }

    const fraction = pointerFraction({ point, boxNode })

    if (isNil(fraction)) {
      return
    }

    setGhost(ghostOf({ fractionX: fraction.x, fractionY: fraction.y, width, height, box }))
  }

  const handleLeave = (): void => {
    setGhost(null)
  }

  const handleDrop = (payload: unknown, point: DragPoint): void => {
    setGhost(null)

    if (!isMediaDragPayload(payload)) {
      return
    }

    const fraction = fractionAt(point)

    if (isNil(fraction)) {
      return
    }

    const run = async () => {
      try {
        const item = await resolveMediaDrag(payload)

        if (!isNil(item)) {
          placeItems([item], fraction)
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

  return { ghost, isDragging, handleFileDrop }
}
