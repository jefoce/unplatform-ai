'use client'

import { type DragEvent, type RefObject, useState } from 'react'
import { isNil } from 'lodash-es'

import { readMediaDrag } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { currentMediaDragPayload } from '@/lib/media-drag'
import { toastError } from '@/lib/notify'

import { allowMediaDrop } from './drag-drop'
import type { StageBox } from './mask-stage-box'
import { resolveMediaDrag } from './resolve-media-drag'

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
  handleDragOver: (event: DragEvent<HTMLDivElement>) => void
  handleDragLeave: (event: DragEvent<HTMLDivElement>) => void
  handleDrop: (event: DragEvent<HTMLDivElement>) => void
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
  event: DragEvent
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
  const { event, area, box } = params
  const rect = area.getBoundingClientRect()

  return {
    x: clampFraction((event.clientX - rect.left - box.left) / box.width),
    y: clampFraction((event.clientY - rect.top - box.top) / box.height),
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

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    const isMedia = allowMediaDrop(event)
    const area = areaRef.current

    if (!isMedia || isNil(area) || isNil(box) || isNil(currentMediaDragPayload())) {
      return
    }

    const fraction = pointerFraction({ event, area, box })

    setGhost(ghostOf({ fractionX: fraction.x, fractionY: fraction.y, width, height, box }))
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (isNil(event.relatedTarget)) {
      setGhost(null)
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    allowMediaDrop(event)

    // WKWebView can return empty custom data on drop. The dragstart payload is the fallback.
    const payload = currentMediaDragPayload() ?? readMediaDrag(event.dataTransfer)
    const area = areaRef.current

    setGhost(null)

    if (isNil(payload) || isNil(area) || isNil(box)) {
      return
    }

    const fraction = pointerFraction({ event, area, box })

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

  return { ghost, handleDragOver, handleDragLeave, handleDrop }
}
