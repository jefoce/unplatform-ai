'use client'

import { useContext, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import { cn } from '@/lib/cn'

import type { MaskEditTool } from './mask-editor-types'
import { TINT } from './mask-raster'
import type { MaskShapePreview } from './mask-shape'
import { useIsMaskTextOpen } from './mask-text-lock-store'
import { MaskZoomContext } from './mask-zoom'
import { MaskShapeOutline } from './MaskShapeOutline'
import { useMaskPointer } from './use-mask-pointer'
import { useMaskRenderer } from './use-mask-renderer'

function maskSignature(mask: Uint8Array | null): string {
  if (isNil(mask)) {
    return 'empty'
  }

  let hash = 2166136261
  const step = Math.max(1, Math.floor(mask.length / 4096))

  for (let index = 0; index < mask.length; index += step) {
    hash = Math.imul(hash ^ (mask[index] ?? 0), 16777619)
  }

  return `${mask.length}:${hash >>> 0}`
}

function cursorClassOf(tool: MaskEditTool, isPanMode: boolean): string {
  if (isPanMode) {
    return ''
  }

  if (tool === 'brush' || tool === 'erase') {
    return 'cursor-none'
  }

  return 'cursor-crosshair'
}

interface MaskCanvasProps {
  width: number
  height: number
  isReady: boolean
  mask: Uint8Array | null
  radius: number
  hardness: number
  tool: MaskEditTool
  isSegmentAllowed: boolean
  tint?: readonly [number, number, number, number]
  isPanMode: boolean
  redrawKey: number
  onStrokeMask: (mask: Uint8Array) => void
  boxPreview: ToolBox | null
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
  onBoxPreview: (box: ToolBox | null) => void
}

/**
 * Full-resolution mask canvas plus a transparent input canvas for the pointer.
 * A stroke paints the preview into the mask canvas from an image-pixel copy.
 */
export function MaskCanvas(props: MaskCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef<HTMLCanvasElement>(null)
  const [shapePreview, setShapePreview] = useState<MaskShapePreview | null>(null)
  const viewScale = useContext(MaskZoomContext).scale
  const isTextOpen = useIsMaskTextOpen()
  const cursorClass = cursorClassOf(props.tool, props.isPanMode)

  const rendererRef = useMaskRenderer({
    canvasRef,
    mask: props.mask,
    width: props.width,
    height: props.height,
    redrawKey: props.redrawKey,
    viewScale,
    tint: props.tint ?? TINT,
  })

  const handlers = useMaskPointer({
    canvasRef,
    rendererRef,
    mask: props.mask,
    width: props.width,
    height: props.height,
    radius: props.radius,
    hardness: props.hardness,
    tint: props.tint ?? TINT,
    tool: props.tool,
    isSegmentAllowed: props.isSegmentAllowed,
    isPanMode: props.isPanMode,
    onStrokeMask: props.onStrokeMask,
    onShapePreview: setShapePreview,
    onSegmentPoint: props.onSegmentPoint,
    onSegmentBox: props.onSegmentBox,
    onBoxPreview: props.onBoxPreview,
  })

  const canHandlePointer = !isTextOpen && props.isReady
  const onPointerDown = canHandlePointer ? handlers.onPointerDown : undefined

  return (
    <div
      data-mask-canvas
      data-mask-signature={maskSignature(props.mask)}
      data-mask-renderer="main"
      className="absolute inset-0 size-full touch-none"
    >
      <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-label="Mask canvas" />
      {!isNil(props.boxPreview) && (
        <svg
          data-mask-box-preview
          aria-hidden
          className="pointer-events-none absolute inset-0 size-full"
          viewBox={`0 0 ${props.width} ${props.height}`}
        >
          <rect
            x={props.boxPreview.x1}
            y={props.boxPreview.y1}
            width={props.boxPreview.x2 - props.boxPreview.x1}
            height={props.boxPreview.y2 - props.boxPreview.y1}
            fill="var(--color-accent)"
            fillOpacity={0.06}
            stroke="var(--color-accent)"
            strokeOpacity={0.8}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {!isNil(shapePreview) && (
        <MaskShapeOutline preview={shapePreview} width={props.width} height={props.height} />
      )}
      <canvas
        ref={liveRef}
        onPointerDown={onPointerDown}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerUp}
        className={cn('absolute inset-0 size-full', cursorClass)}
        aria-label="Mask canvas input"
      />
    </div>
  )
}
