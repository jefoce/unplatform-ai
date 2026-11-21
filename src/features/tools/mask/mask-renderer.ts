import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { clipMaskRect, type MaskRect } from '@/core/tools/mask/mask-region'

import { buildTintPixels } from './mask-raster'

interface SetMaskParams extends PixelSize {
  mask: Uint8Array
}

interface PaintRegionParams {
  rect: MaskRect
}

export interface Renderer {
  setMask: (params: SetMaskParams) => void
  paintRegion: (params: PaintRegionParams) => void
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

function createLocalRenderer(canvas: HTMLCanvasElement, size: PixelSize): Renderer {
  const context = canvas.getContext('2d', { alpha: true, desynchronized: true })
  let mask: Uint8Array | null = null
  let maskSize: PixelSize = { width: size.width, height: size.height }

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
    const pixels = buildTintPixels({ mask, maskWidth: maskSize.width, rect })

    context.putImageData(new ImageData(pixels, rect.width, rect.height), 0, 0)
  }

  return {
    setMask: (params) => {
      mask = params.mask
      maskSize = { width: params.width, height: params.height }

      drawAll()
    },
    paintRegion: ({ rect }) => {
      if (isNil(context) || isNil(mask)) {
        return
      }

      const clipped = clipMaskRect(rect, { width: canvas.width, height: canvas.height })

      if (isNil(clipped)) {
        return
      }

      const pixels = buildTintPixels({ mask, maskWidth: maskSize.width, rect: clipped })

      context.putImageData(
        new ImageData(pixels, clipped.width, clipped.height),
        clipped.x,
        clipped.y,
      )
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
export function createRenderer(canvas: HTMLCanvasElement, size: PixelSize): Renderer {
  const pending = PENDING_DISPOSE.get(canvas)

  if (!isNil(pending)) {
    clearTimeout(pending)
    PENDING_DISPOSE.delete(canvas)
  }

  const existing = RENDERERS.get(canvas)

  if (!isNil(existing)) {
    return existing
  }

  const renderer = createLocalRenderer(canvas, size)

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
