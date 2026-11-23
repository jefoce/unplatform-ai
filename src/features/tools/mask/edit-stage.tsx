'use client'

import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'
import { ZoomControls } from '@/ui/ZoomControls'

import { MaskZoomContext } from './mask-zoom'
import { useEditZoom } from './use-edit-zoom'

interface EditStageProps {
  children: ReactNode
  imageSrc: string
  resetKey: string
  width: number
  height: number
  isPanMode: boolean
}

interface StageBox {
  left: number
  top: number
  width: number
  height: number
}

interface ContainedBoxParams {
  areaWidth: number
  areaHeight: number
  ratio: number
}

function containedBox(params: ContainedBoxParams): StageBox | null {
  const { areaWidth, areaHeight, ratio } = params

  if (areaWidth <= 0 || areaHeight <= 0 || ratio <= 0) {
    return null
  }

  const width = Math.min(areaWidth, areaHeight * ratio)
  const height = width / ratio

  return { left: (areaWidth - width) / 2, top: (areaHeight - height) / 2, width, height }
}

interface UseStageBoxParams {
  areaRef: RefObject<HTMLDivElement | null>
  ratio: number
}

function useStageBox(params: UseStageBoxParams): StageBox | null {
  const { areaRef, ratio } = params
  const [box, setBox] = useState<StageBox | null>(null)

  useEffect(() => {
    const area = areaRef.current

    if (isNil(area)) {
      return
    }

    const update = () => {
      setBox(
        containedBox({
          areaWidth: area.clientWidth,
          areaHeight: area.clientHeight,
          ratio,
        }),
      )
    }

    update()

    const observer = new ResizeObserver((entries) => {
      const [entry] = entries

      if (!isNil(entry)) {
        setBox(
          containedBox({
            areaWidth: entry.contentRect.width,
            areaHeight: entry.contentRect.height,
            ratio,
          }),
        )
      }
    })

    observer.observe(area)

    return () => {
      observer.disconnect()
    }
  }, [areaRef, ratio])

  return box
}

/**
 * Image and canvas stage sized to the image box, with wheel zoom and panning.
 */
export function EditStage(props: EditStageProps) {
  const { width, height, isPanMode } = props
  const areaRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const isSized = width > 0 && height > 0
  const ratio = isSized ? width / height : 1
  const box = useStageBox({ areaRef, ratio })
  const zoom = useEditZoom({ containerRef, resetKey: props.resetKey, isPanMode })
  const willChange = zoom.state.scale > 1 ? 'transform' : undefined
  const isPannable = isPanMode || zoom.state.scale > 1
  const isZoomed = zoom.state.scale > 1
  // Above fit the stage covers the clip, so the fit padding never shows around a zoomed image.
  const areaPosition = isZoomed ? 'absolute inset-0' : 'relative size-full'

  return (
    <div
      ref={areaRef}
      data-stage-bleed={isZoomed}
      className={cn('group/zoom flex items-center justify-center overflow-hidden', areaPosition)}
    >
      <div
        ref={containerRef}
        onWheel={zoom.handleWheel}
        onPointerDown={zoom.handlePointerDown}
        onPointerMove={zoom.handlePointerMove}
        onPointerUp={zoom.handlePointerUp}
        onPointerCancel={zoom.handlePointerUp}
        className={cn(
          'relative size-full touch-none overflow-hidden rounded-xl select-none',
          isPannable && !zoom.isPanning && 'cursor-grab',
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
      </div>
      {!isNil(box) && (
        <div
          className="pointer-events-none absolute"
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        >
          <ZoomControls
            percent={`${Math.round(zoom.state.scale * 100)}%`}
            onZoomIn={zoom.handleZoomIn}
            onZoomOut={zoom.handleZoomOut}
            onFit={zoom.handleFit}
          />
        </div>
      )}
    </div>
  )
}
