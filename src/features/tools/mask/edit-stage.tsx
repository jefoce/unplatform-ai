'use client'

import { type ReactNode, useRef } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'

import { EditorDropHighlight } from './editor-drop-highlight'
import { MaskDisplayScaleContext } from './mask-display-scale'
import { MaskDropGhost } from './mask-drop-ghost'
import { type StageBox, stageDisplayScale } from './mask-stage-box'
import { MaskStageBrush } from './mask-stage-brush'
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
          'relative size-full touch-none overflow-hidden rounded-control select-none',
          (isPanMode || zoom.state.scale > 1) && !zoom.isPanning && 'cursor-grab',
          zoom.isPanning && 'cursor-grabbing',
        )}
      >
        <div style={{ transform: zoom.transform }} className="relative size-full">
          {!isNil(box) && (
            <div
              data-mask-image
              data-mask-image-box
              className="absolute"
              style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
            >
              <RetryImage
                src={props.imageSrc}
                alt=""
                aria-hidden
                draggable={false}
                className="pointer-events-none size-full object-fill"
              />
              <MaskDisplayScaleContext.Provider value={displayScaleFor(box, width)}>
                <MaskZoomContext.Provider value={zoom.state.scale}>
                  {props.children}
                </MaskZoomContext.Provider>
                <MaskStageBrush
                  radius={props.brushRadius}
                  hardness={props.brushHardness}
                  isBrushCursor={props.isBrushCursor}
                />
              </MaskDisplayScaleContext.Provider>
              {!isNil(drop.ghost) && <MaskDropGhost ghost={drop.ghost} />}
            </div>
          )}
        </div>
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
