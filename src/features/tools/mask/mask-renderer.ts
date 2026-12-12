import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { clipMaskRect, type MaskRect } from '@/core/tools/mask/mask-region'

import { buildTintPixels, TINT } from './mask-raster'

interface SetMaskParams extends PixelSize {
  mask: Uint8Array
}

interface PaintRegionParams {
  rect: MaskRect
}

interface PaintMaskRegionParams {
  mask: Uint8Array
  rect: MaskRect
}

interface RendererParams {
  size: PixelSize
  tint?: readonly [number, number, number, number]
}

export interface Renderer {
  setMask: (params: SetMaskParams) => void
  setTint: (tint: readonly [number, number, number, number]) => void
  paintRegion: (params: PaintRegionParams) => void
  paintMaskRegion: (params: PaintMaskRegionParams) => void
  resize: (size: PixelSize) => void
  setViewScale: (scale: number) => void
  dispose: () => void
}

type TimerId = ReturnType<typeof setTimeout>

const RENDERERS = new WeakMap<HTMLCanvasElement, Renderer>()
const PENDING_DISPOSE = new WeakMap<HTMLCanvasElement, TimerId>()
const MAX_CANVAS_SCALE = 1

/**
 * Canvas pixels stay crisp only when the stage zooms past 1:1.
 */
export function isPixelatedScale(scale: number): boolean {
  return scale > MAX_CANVAS_SCALE
}

function createLocalRenderer(canvas: HTMLCanvasElement, params: RendererParams): Renderer {
  const { size } = params
  const context = canvas.getContext('2d', { alpha: true, desynchronized: true })
  let mask: Uint8Array | null = null
  let maskSize: PixelSize = { width: size.width, height: size.height }
  let tint = params.tint ?? TINT

  canvas.width = size.width
  canvas.height = size.height
  canvas.dataset.maskRenderer = 'main'

  function drawAll(): void {
    if (isNil(context)) {
      return
    }

    if (isNil(mask)) {
      context.clearRect(0, 0, canvas.width, canvas.height)

      return
    }

    const rect = { x: 0, y: 0, width: canvas.width, height: canvas.height }
    const pixels = buildTintPixels({ mask, maskWidth: maskSize.width, rect, tint })

    context.putImageData(new ImageData(pixels, rect.width, rect.height), 0, 0)
  }

  function paintMask(maskData: Uint8Array, rect: MaskRect): void {
    if (isNil(context)) {
      return
    }

    const clipped = clipMaskRect(rect, { width: canvas.width, height: canvas.height })

    if (isNil(clipped)) {
      return
    }

    const pixels = buildTintPixels({
      mask: maskData,
      maskWidth: maskSize.width,
      rect: clipped,
      tint,
    })

    context.putImageData(new ImageData(pixels, clipped.width, clipped.height), clipped.x, clipped.y)
  }

  return {
    setMask: (params) => {
      mask = params.mask
      maskSize = { width: params.width, height: params.height }

      drawAll()
    },
    setTint: (next) => {
      tint = next

      drawAll()
    },
    paintRegion: ({ rect }) => {
      if (isNil(mask)) {
        return
      }

      paintMask(mask, rect)
    },
    paintMaskRegion: ({ mask: nextMask, rect }) => {
      paintMask(nextMask, rect)
    },
    resize: (next) => {
      if (canvas.width === next.width && canvas.height === next.height) {
        return
      }

      canvas.width = next.width
      canvas.height = next.height
      drawAll()
    },
    setViewScale: (scale) => {
      if (isNil(context)) {
        return
      }

      const isPixelated = isPixelatedScale(scale)

      if (isPixelated) {
        canvas.style.imageRendering = 'pixelated'
      } else {
        canvas.style.imageRendering = ''
      }

      context.imageSmoothingEnabled = !isPixelated
    },
    dispose: () => {},
  }
}

/**
 * One renderer per canvas element. Painting stays on the main thread.
 */
export function createRenderer(
  canvas: HTMLCanvasElement,
  params: RendererParams = { size: { width: 0, height: 0 }, tint: TINT },
): Renderer {
  const pending = PENDING_DISPOSE.get(canvas)

  if (!isNil(pending)) {
    clearTimeout(pending)
    PENDING_DISPOSE.delete(canvas)
  }

  const existing = RENDERERS.get(canvas)

  if (!isNil(existing)) {
    return existing
  }

  const renderer = createLocalRenderer(canvas, params)

  RENDERERS.set(canvas, renderer)

  return renderer
}

/**
 * Disposes after the current task, so a StrictMode remount reuses the renderer.
 */
export function releaseRenderer(canvas: HTMLCanvasElement): void {
  const pending = PENDING_DISPOSE.get(canvas)

  if (!isNil(pending)) {
    clearTimeout(pending)
  }

  const timer: TimerId = setTimeout(() => {
    PENDING_DISPOSE.delete(canvas)
    const renderer = RENDERERS.get(canvas)

    if (isNil(renderer)) {
      return
    }

    renderer.dispose()
    RENDERERS.delete(canvas)
  }, 0)

  PENDING_DISPOSE.set(canvas, timer)
}
