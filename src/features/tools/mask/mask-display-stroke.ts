import { isNil } from 'lodash-es'

import { clipMaskRect, type MaskRect, unionMaskRects } from '@/core/tools/mask/mask-region'
import {
  createMaskStrokeSession,
  type MaskPoint,
  type MaskStrokeSession,
} from '@/core/tools/mask/mask-stroke'

import type { Renderer } from './mask-renderer'

interface CreateLiveStrokeParams {
  renderer: Renderer
  mask: Uint8Array
  width: number
  height: number
  radius: number
  hardness: number
  isErase: boolean
  zoomScale?: number
}

export interface LiveStrokeSession {
  dab: (point: MaskPoint) => void
  extend: (point: MaskPoint) => void
  finish: () => MaskPoint[]
  clear: () => void
  previewMask: () => Uint8Array
}

interface PreviewStrokeParams {
  session: MaskStrokeSession
  preview: Uint8Array
  renderer: Renderer
  width: number
  height: number
}

interface PreviewStroke {
  paint: (rect: MaskRect | null) => void
  queue: (point: MaskPoint) => void
  flush: () => void
  clear: () => void
  lastRect: () => MaskRect | null
}

type TimerId = ReturnType<typeof setTimeout>

interface PaintRectParams {
  rect: MaskRect | null
  preview: Uint8Array
  renderer: Renderer
  width: number
  height: number
  dirty: MaskRect | null
}

interface PaintRectResult {
  dirty: MaskRect | null
  clipped: MaskRect | null
}

function paintRect(params: PaintRectParams): PaintRectResult {
  const { rect, preview, renderer, width, height, dirty } = params

  if (isNil(rect)) {
    return { dirty, clipped: null }
  }

  const clipped = clipMaskRect(rect, { width, height })

  if (isNil(clipped)) {
    return { dirty, clipped: null }
  }

  renderer.paintMaskRegion({ mask: preview, rect: clipped })

  let nextDirty = dirty

  if (isNil(dirty)) {
    nextDirty = clipped
  } else {
    nextDirty = unionMaskRects(dirty, clipped)
  }

  return {
    dirty: nextDirty,
    clipped,
  }
}

/**
 * Coalesces pointer samples into one preview frame. The first dab paints at
 * once, every later sample joins the next scheduled flush.
 */
function createPreviewStroke(params: PreviewStrokeParams): PreviewStroke {
  const { session, preview, renderer, width, height } = params
  const pending: MaskPoint[] = []
  let timer: TimerId | null = null
  let dirty: MaskRect | null = null
  let last: MaskRect | null = null

  const paint = (rect: MaskRect | null): void => {
    const result = paintRect({ rect, preview, renderer, width, height, dirty })

    dirty = result.dirty
    last = result.clipped
  }

  const flush = (): void => {
    if (!isNil(timer)) {
      clearTimeout(timer)
      timer = null
    }

    const batch = pending.splice(0, pending.length)

    for (const point of batch) {
      paint(session.extend(point))
    }
  }

  const queue = (point: MaskPoint): void => {
    pending.push(point)

    if (!isNil(timer)) {
      return
    }

    timer = setTimeout(() => {
      timer = null
      flush()
    }, 0)
  }

  return {
    paint,
    queue,
    flush,
    lastRect: () => {
      return last
    },
    clear: () => {
      if (!isNil(timer)) {
        clearTimeout(timer)
        timer = null
      }

      pending.length = 0

      if (!isNil(dirty)) {
        renderer.paintRegion({ rect: dirty })
      }

      dirty = null
      last = null
    },
  }
}

/**
 * Paints the live stroke from an image-pixel copy of the mask.
 * The displayed pixels and the applied mask come from one stroke session.
 */
export function createLiveStroke(params: CreateLiveStrokeParams): LiveStrokeSession | null {
  const { renderer, mask, width, height, radius, hardness, isErase } = params

  if (width <= 0 || height <= 0 || mask.length !== width * height) {
    return null
  }

  const preview = mask.slice()

  const session = createMaskStrokeSession({
    mask: preview,
    width,
    height,
    radius,
    hardness,
    isErase,
  })

  const painter = createPreviewStroke({ session, preview, renderer, width, height })
  const points: MaskPoint[] = []

  return {
    dab(point) {
      points.push(point)
      painter.paint(session.dab(point))
    },
    extend(point) {
      points.push(point)
      painter.queue(point)
    },
    finish() {
      painter.flush()

      if (points.length > 0) {
        session.finish()
        painter.paint(painter.lastRect())
      }

      return points.slice()
    },
    clear() {
      painter.clear()
    },
    previewMask() {
      return preview
    },
  }
}
