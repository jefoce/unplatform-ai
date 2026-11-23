'use client'

import { type DragEvent, useRef } from 'react'
import { isNil } from 'lodash-es'

import { readMediaDrag } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { MaskSlot } from '@/core/tools/mask/masks'
import { toastError } from '@/lib/notify'
import { MediaStage } from '@/ui/MediaStage'

import { allowMediaDrop } from './drag-drop'
import { EditStage } from './edit-stage'
import { MaskCanvas } from './mask-canvas'
import type { MaskEditorState } from './mask-editor-state'
import { resolveMediaDrag } from './resolve-media-drag'

interface MaskEditStageProps {
  editor: MaskEditorState
  activeRegionIndex: number
  onDropRef: (item: UploadItem, regionIndex: number) => void
}

interface RegionAtPixelParams {
  slots: MaskSlot[]
  activeId: string | null
  activeMask: Uint8Array | null
  width: number
  px: number
  py: number
}

function regionAtPixel(params: RegionAtPixelParams): number | null {
  const { slots, activeId, activeMask, width, px, py } = params

  for (const [index, slot] of slots.entries()) {
    const mask = slot.id === activeId ? activeMask : slot.mask

    if (!isNil(mask) && (mask[py * width + px] ?? 0) > 0) {
      return index + 1
    }
  }

  return null
}

interface DropPixelParams {
  width: number
  height: number
  rect: DOMRect
  clientX: number
  clientY: number
}

interface MaskDropPoint {
  px: number
  py: number
}

/**
 * Mask pixel under a drop, null when it lands outside the fitted image.
 */
function dropPixel(params: DropPixelParams): MaskDropPoint | null {
  const { width, height, rect, clientX, clientY } = params
  const scale = Math.min(rect.width / width, rect.height / height)

  if (scale <= 0) {
    return null
  }

  const left = rect.left + (rect.width - width * scale) / 2
  const top = rect.top + (rect.height - height * scale) / 2
  const px = Math.floor((clientX - left) / scale)
  const py = Math.floor((clientY - top) / scale)

  if (px < 0 || py < 0 || px >= width || py >= height) {
    return null
  }

  return { px, py }
}

/**
 * Area 1: the image stage. A ref dropped on a painted pixel links to that region.
 */
export function MaskEditStage(props: MaskEditStageProps) {
  const { editor, activeRegionIndex } = props
  const stageRef = useRef<HTMLDivElement>(null)

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()

    const payload = readMediaDrag(event.dataTransfer)
    const node = stageRef.current

    if (isNil(payload) || isNil(node)) {
      return
    }

    const rect = node.getBoundingClientRect()

    if (rect.width <= 0 || rect.height <= 0) {
      return
    }

    const pixel = dropPixel({
      width: editor.width,
      height: editor.height,
      rect,
      clientX: event.clientX,
      clientY: event.clientY,
    })

    let painted: number | null = null

    if (!isNil(pixel)) {
      painted = regionAtPixel({
        slots: editor.maskSlots,
        activeId: editor.activeMaskId,
        activeMask: editor.mask,
        width: editor.width,
        px: pixel.px,
        py: pixel.py,
      })
    }

    resolveMediaDrag(payload)
      .then((item) => {
        if (!isNil(item)) {
          props.onDropRef(item, painted ?? activeRegionIndex)
        }
      })
      .catch(toastError)
  }

  return (
    <MediaStage backdrop={{ kind: 'image', src: editor.src }}>
      <div
        ref={stageRef}
        data-mask-stage
        onDrop={handleDrop}
        onDragOver={allowMediaDrop}
        className="size-full"
      >
        <EditStage
          imageSrc={editor.src}
          resetKey={editor.src}
          width={editor.width}
          height={editor.height}
          isPanMode={editor.isPanMode || editor.tool === 'hand'}
        >
          <MaskCanvas
            width={editor.width}
            height={editor.height}
            mask={editor.mask}
            tool={editor.tool}
            radius={editor.radius}
            hardness={editor.hardness}
            isPanMode={editor.isPanMode}
            redrawKey={editor.redrawKey}
            onStrokeMask={editor.onStrokeMask}
            onSegmentPoint={editor.onSegmentPoint}
            onSegmentBox={editor.onSegmentBox}
          />
        </EditStage>
      </div>
    </MediaStage>
  )
}
