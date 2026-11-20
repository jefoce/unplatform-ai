'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'

import type { MaskEditTool } from './mask-editor-types'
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

interface MaskCanvasProps {
  width: number
  height: number
  mask: Uint8Array | null
  radius: number
  hardness: number
  tool: MaskEditTool
  onCommit: (mask: Uint8Array) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

/**
 * Transparent overlay that draws the mask tint and commits one full-resolution
 * stroke at pointer up. The image is a separate layer below it.
 */
export function MaskCanvas(props: MaskCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const rendererRef = useMaskRenderer({
    containerRef,
    canvasRef,
    mask: props.mask,
    width: props.width,
    height: props.height,
  })

  const handlers = useMaskPointer({
    canvasRef,
    rendererRef,
    mask: props.mask,
    width: props.width,
    height: props.height,
    radius: props.radius,
    hardness: props.hardness,
    tool: props.tool,
    onCommit: props.onCommit,
    onSegmentPoint: props.onSegmentPoint,
    onSegmentBox: props.onSegmentBox,
  })

  return (
    <div ref={containerRef} className="absolute inset-0 size-full">
      <canvas
        ref={canvasRef}
        onPointerDown={handlers.onPointerDown}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        onPointerCancel={handlers.onPointerUp}
        data-mask-canvas
        data-mask-signature={maskSignature(props.mask)}
        className="absolute inset-0 size-full cursor-crosshair touch-none"
        aria-label="Mask canvas"
      />
    </div>
  )
}
