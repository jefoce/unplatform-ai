'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaItem } from './mask-area-model'
import { TINT } from './mask-raster'

const SWATCH = 24

interface MaskLayerSwatchProps {
  area: MaskAreaItem
  width: number
  height: number
}

interface DrawParams {
  area: MaskAreaItem
  width: number
  height: number
}

function drawRect(context: CanvasRenderingContext2D, params: DrawParams): void {
  const { area } = params

  if (isNil(area.rect)) {
    return
  }

  context.fillRect(
    area.rect.x * SWATCH,
    area.rect.y * SWATCH,
    area.rect.w * SWATCH,
    area.rect.h * SWATCH,
  )
}

function drawMask(context: CanvasRenderingContext2D, params: DrawParams): void {
  const { area, width, height } = params
  const mask = area.mask

  if (isNil(mask) || width <= 0 || height <= 0) {
    return
  }

  for (let y = 0; y < SWATCH; y += 1) {
    const sourceY = Math.min(height - 1, Math.floor((y * height) / SWATCH))

    for (let x = 0; x < SWATCH; x += 1) {
      const sourceX = Math.min(width - 1, Math.floor((x * width) / SWATCH))

      if ((mask[sourceY * width + sourceX] ?? 0) > 0) {
        context.fillRect(x, y, 1, 1)
      }
    }
  }
}

/**
 * Tiny mask preview beside a layer row.
 */
export function MaskLayerSwatch(props: MaskLayerSwatchProps) {
  const { area, width, height } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current

    if (isNil(canvas)) {
      return
    }

    const context = canvas.getContext('2d')

    if (isNil(context)) {
      return
    }

    context.clearRect(0, 0, SWATCH, SWATCH)
    context.fillStyle = `rgba(${String(TINT[0])}, ${String(TINT[1])}, ${String(TINT[2])}, 0.8)`

    if (area.shape === 'rect') {
      drawRect(context, { area, width, height })

      return
    }

    drawMask(context, { area, width, height })
  }, [area, height, width])

  return (
    <canvas
      ref={canvasRef}
      width={SWATCH}
      height={SWATCH}
      aria-hidden
      data-mask-layer-swatch
      className="size-6 shrink-0 rounded-chip bg-page"
    />
  )
}
