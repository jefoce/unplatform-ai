'use client'

import { type DragEvent, type ReactNode } from 'react'

import { cn } from '@/lib/cn'

import { useViewerZoom } from './use-viewer-zoom'
import { useZoomInput, useZoomRenderCount, useZoomView } from './use-zoom-layer'
import { useZoomControls, useZoomPan } from './use-zoom-pan'
import { ZoomControls } from './ZoomControls'

interface ZoomLayerProps {
  children: ReactNode
  resetKey: string

  /**
   * Shared slot for the zoom and pan, omitted for a throwaway layer.
   */
  stateKey?: string

  /**
   * Image width over height, used to decide when the pan resets.
   */
  aspect?: number
  maxScale?: number
}

function handleDragStart(event: DragEvent<HTMLDivElement>) {
  event.preventDefault()
}

/**
 * Optional zoom and pan for photo content, the rest of the stage stays put.
 */
export function ZoomLayer(props: ZoomLayerProps) {
  const { children, resetKey, stateKey, aspect, maxScale = 8 } = props
  const { layerRef, contentRef, view } = useZoomView(resetKey)
  const { zoom, setZoom } = useViewerZoom({ stateKey, resetKey, aspect, view })

  const pan = useZoomPan({ view, scale: zoom.scale, offset: zoom.offset, setZoom, contentRef })

  useZoomInput({ contentRef, dragRef: pan.dragRef, layerRef, view, zoom, maxScale, setZoom })
  useZoomRenderCount()

  const controls = useZoomControls({ view, zoom, maxScale, setZoom })

  const isZoomed = zoom.scale > 1
  const transform = `translate3d(${zoom.offset.x}px, ${zoom.offset.y}px, 0) scale(${zoom.scale})`
  const percent = `${Math.round(zoom.scale * 100)}%`
  const willChange = isZoomed ? 'transform' : undefined

  // Above fit the layer covers the stage clip, so the fit padding never shows around a zoomed image.
  const layerPosition = isZoomed ? 'absolute inset-0' : 'relative size-full'

  return (
    <div
      ref={layerRef}
      data-stage-bleed={isZoomed}
      onDoubleClick={controls.handleDoubleClick}
      onPointerDown={pan.handlePointerDown}
      onPointerMove={pan.handlePointerMove}
      onPointerUp={pan.handlePointerUp}
      onPointerCancel={pan.handlePointerCancel}
      onDragStart={handleDragStart}
      className={cn(
        'group/zoom flex touch-none items-center justify-center overflow-hidden rounded-xl select-none',
        layerPosition,
        isZoomed && !pan.isDragging && 'cursor-grab',
        pan.isDragging && 'cursor-grabbing',
      )}
    >
      <div
        ref={contentRef}
        data-zoom-content=""
        data-zoom-scale={zoom.scale}
        data-zoom-offset={`${zoom.offset.x},${zoom.offset.y}`}
        style={{
          transform,
          transformOrigin: `${view.contentLeft}px ${view.contentTop}px`,
          willChange,
        }}
        className={cn(
          'relative flex size-full items-center justify-center',
          zoom.isAnimated && !pan.isDragging && 'transition-transform duration-150',
        )}
      >
        {children}
      </div>

      <ZoomControls
        percent={percent}
        onZoomIn={controls.handleZoomIn}
        onZoomOut={controls.handleZoomOut}
        onFit={controls.handleFit}
      />
    </div>
  )
}
