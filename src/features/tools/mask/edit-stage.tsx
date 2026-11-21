'use client'

import { type ReactNode, useRef } from 'react'

import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'
import { ZoomControls } from '@/ui/ZoomControls'

import { MaskZoomContext } from './mask-zoom'
import { useEditZoom } from './use-edit-zoom'

interface EditStageProps {
  children: ReactNode
  imageSrc: string
  resetKey: string
}

/**
 * Image and canvas stage with wheel zoom and middle-button panning.
 */
export function EditStage(props: EditStageProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const zoom = useEditZoom(containerRef, props.resetKey)
  const willChange = zoom.state.scale > 1 ? 'transform' : undefined

  return (
    <div
      ref={containerRef}
      onWheel={zoom.handleWheel}
      onPointerDown={zoom.handlePointerDown}
      onPointerMove={zoom.handlePointerMove}
      onPointerUp={zoom.handlePointerUp}
      onPointerCancel={zoom.handlePointerUp}
      className={cn(
        'group/zoom relative size-full touch-none overflow-hidden rounded-xl select-none',
        zoom.state.scale > 1 && !zoom.isPanning && 'cursor-grab',
        zoom.isPanning && 'cursor-grabbing',
      )}
    >
      <div
        style={{
          transform: zoom.transform,
          willChange,
        }}
        className="relative size-full"
      >
        <div data-mask-image className="pointer-events-none absolute inset-0">
          <RetryImage
            src={props.imageSrc}
            alt=""
            aria-hidden
            draggable={false}
            className="size-full object-contain"
          />
        </div>
        <MaskZoomContext.Provider value={zoom.state.scale}>
          {props.children}
        </MaskZoomContext.Provider>
      </div>
      <ZoomControls
        percent={`${Math.round(zoom.state.scale * 100)}%`}
        onZoomIn={zoom.handleZoomIn}
        onZoomOut={zoom.handleZoomOut}
        onFit={zoom.handleFit}
      />
    </div>
  )
}
