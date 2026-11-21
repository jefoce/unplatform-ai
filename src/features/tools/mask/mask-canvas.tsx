'use client'

import { useContext, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { MaskDelta } from '@/core/tools/mask/undo-stack'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'

import type { MaskEditTool } from './mask-editor-types'
import { MaskZoomContext } from './mask-zoom'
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
  redrawKey: number
  onStroke: (delta: MaskDelta) => void
  onSegmentPoint: (point: ToolPoint) => void
  onSegmentBox: (box: ToolBox) => void
}

/**
 * Full-resolution mask overlay painted with typed arrays on the main thread.
 * The canvas is stretched by CSS, so zoom never resamples the buffer.
 */
export function MaskCanvas(props: MaskCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewScale = useContext(MaskZoomContext)

  const rendererRef = useMaskRenderer({
    canvasRef,
    mask: props.mask,
    width: props.width,
    height: props.height,
    redrawKey: props.redrawKey,
    viewScale,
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
    onStroke: props.onStroke,
    onSegmentPoint: props.onSegmentPoint,
    onSegmentBox: props.onSegmentBox,
  })

  return (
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
  )
}
