'use client'

import { type DragEvent, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { MaskSlot } from '@/core/tools/mask/masks'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { MediaStage } from '@/ui/MediaStage'

import { EditStage } from './edit-stage'
import { MaskCanvas } from './mask-canvas'
import type { MaskEditorState } from './mask-editor-state'

interface MaskEditStageProps {
  editor: MaskEditorState
  activeRegionIndex: number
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

/**
 * Area 1: the image stage. A ref dropped on a painted pixel links to that region.
 */
export function MaskEditStage(props: MaskEditStageProps) {
  const { editor, activeRegionIndex } = props
  const stageRef = useRef<HTMLDivElement>(null)

  const link = useMaskRegionsStore((state) => {
    return state.link
  })

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()

    const refId = event.dataTransfer.getData('text/plain')
    const node = stageRef.current

    if (refId === '' || isNil(node)) {
      return
    }

    const rect = node.getBoundingClientRect()

    if (rect.width <= 0 || rect.height <= 0) {
      return
    }

    const px = Math.floor(((event.clientX - rect.left) / rect.width) * editor.width)
    const py = Math.floor(((event.clientY - rect.top) / rect.height) * editor.height)

    const painted = regionAtPixel({
      slots: editor.maskSlots,
      activeId: editor.activeMaskId,
      activeMask: editor.mask,
      width: editor.width,
      px,
      py,
    })

    link(painted ?? activeRegionIndex, refId)
  }

  return (
    <MediaStage backdrop={{ kind: 'image', src: editor.src }}>
      <div ref={stageRef} onDrop={handleDrop} onDragOver={handleDragOver} className="size-full">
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
