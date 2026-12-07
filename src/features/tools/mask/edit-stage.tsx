'use client'

import { type ReactNode, useRef } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { EditorDropHighlight } from './editor-drop-highlight'
import { MaskBrushCursor } from './mask-brush-cursor'
import { MaskDisplayScaleContext } from './mask-display-scale'
import { type StageBox, stageDisplayScale } from './mask-stage-box'
import { MaskStageContent } from './mask-stage-content'
import { MaskStageZoom } from './mask-stage-zoom'
import { MaskZoomContext } from './mask-zoom'
import { useEditZoom } from './use-edit-zoom'
import { useEditorDropTarget } from './use-editor-drop-target'
import { useMaskStageBox } from './use-mask-stage-box'
import { type MaskDropRefParams, useStageDrop } from './use-stage-drop'

interface EditStageProps {
  children: ReactNode
  imageSrc: string
  resetKey: string
  width: number
  height: number
  brushRadius: number
  brushHardness: number
  hasAlpha: boolean
  isBrushCursor: boolean
  isPanMode: boolean
  findAreaAt: (fractionX: number, fractionY: number) => string | null
  onDropRef: (params: MaskDropRefParams) => void
}

function displayScaleFor(box: StageBox | null, width: number): number | null {
  if (isNil(box)) {
    return null
  }

  return stageDisplayScale({ imageWidth: width, boxWidth: box.width })
}

/**
 * Image and canvas stage sized to the fitted image box, with wheel zoom and panning.
 */
export function EditStage(props: EditStageProps) {
  const { width, height, isPanMode } = props
  const areaRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const box = useMaskStageBox({ areaRef, imageWidth: width, imageHeight: height })
  const zoom = useEditZoom({ containerRef, resetKey: props.resetKey, isPanMode })

  const drop = useStageDrop({
    areaRef,
    box,
    width,
    height,
    findAreaAt: props.findAreaAt,
    onDropRef: props.onDropRef,
  })

  const dropTarget = useEditorDropTarget({})

  const isDropActive = dropTarget.isDragging || drop.isDragging
  const displayScale = displayScaleFor(box, width)

  return (
    <div
      ref={areaRef}
      data-mask-stage
      onDragEnter={dropTarget.handleDragEnter}
      onDragOver={dropTarget.handleDragOver}
      onDragLeave={dropTarget.handleDragLeave}
      onDrop={dropTarget.handleDrop}
      className="group/zoom absolute inset-0 flex items-center justify-center overflow-hidden"
    >
      <div
        ref={containerRef}
        onWheel={zoom.handleWheel}
        onPointerDown={zoom.handlePointerDown}
        onPointerMove={zoom.handlePointerMove}
        onPointerUp={zoom.handlePointerUp}
        onPointerCancel={zoom.handlePointerUp}
        className={cn(
          'relative size-full touch-none overflow-hidden rounded-control',
          (isPanMode || zoom.state.scale > 1) && !zoom.isPanning && 'cursor-grab',
          zoom.isPanning && 'cursor-grabbing',
        )}
      >
        <MaskDisplayScaleContext.Provider value={displayScale}>
          <MaskZoomContext.Provider value={zoom.state}>
            {!isNil(box) && !isNil(displayScale) && (
              <MaskStageContent
                box={box}
                imageSrc={props.imageSrc}
                transform={zoom.transform}
                displayScale={displayScale}
                radius={props.brushRadius}
                hardness={props.brushHardness}
                hasAlpha={props.hasAlpha}
                ghost={drop.ghost}
              >
                {props.children}
              </MaskStageContent>
            )}
            <MaskBrushCursor
              radius={props.brushRadius}
              displayScale={displayScale}
              scale={zoom.state.scale}
              stageRef={containerRef}
              isVisible={props.isBrushCursor}
            />
          </MaskZoomContext.Provider>
        </MaskDisplayScaleContext.Provider>
      </div>
      <MaskStageZoom
        box={box}
        scale={zoom.state.scale}
        onZoomIn={zoom.handleZoomIn}
        onZoomOut={zoom.handleZoomOut}
        onFit={zoom.handleFit}
      />
      <EditorDropHighlight isActive={isDropActive} isOver={dropTarget.isOver} />
    </div>
  )
}
