'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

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
  src: string
  maskSrc: string | null
  width: number
  height: number
  mask: Uint8Array | null
  radius: number
  hardness: number
  tool: MaskEditTool
  onMaskLoaded: (mask: Uint8Array) => void
  onCommit: (mask: Uint8Array) => void
}

/**
 * Draws the displayed mask and commits one full-resolution stroke at pointer up.
 */
export function MaskCanvas(props: MaskCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const rendererRef = useMaskRenderer({
    containerRef,
    canvasRef,
    src: props.src,
    maskSrc: props.maskSrc,
    mask: props.mask,
    width: props.width,
    height: props.height,
    onMaskLoaded: props.onMaskLoaded,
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
  })

  const cursorClass = props.tool === 'segment' ? 'cursor-not-allowed' : 'cursor-crosshair'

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
        className={cn('absolute inset-0 size-full touch-none', cursorClass)}
        aria-label="Mask canvas"
      />
    </div>
  )
}
