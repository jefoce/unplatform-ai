import { isNil } from 'lodash-es'

import { clipMaskRect, type MaskRect, unionMaskRects } from '@/core/tools/mask/mask-region'
import { createMaskStrokeSession, type MaskPoint } from '@/core/tools/mask/mask-stroke'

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

  const points: MaskPoint[] = []
  const pending: MaskPoint[] = []
  let timer: ReturnType<typeof setTimeout> | null = null
  let dirty: MaskRect | null = null

  const paint = (rect: MaskRect | null): void => {
    if (isNil(rect)) {
      return
    }

    const clipped = clipMaskRect(rect, { width, height })

    if (isNil(clipped)) {
      return
    }

    if (isNil(dirty)) {
      dirty = clipped
    } else {
      dirty = unionMaskRects(dirty, clipped)
    }

    renderer.paintMaskRegion({ mask: preview, rect: clipped })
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

  const schedule = (): void => {
    if (!isNil(timer)) {
      return
    }

    timer = setTimeout(() => {
      timer = null
      flush()
    }, 0)
  }

  return {
    dab(point) {
      points.push(point)
      paint(session.dab(point))
    },
    extend(point) {
      points.push(point)
      pending.push(point)
      schedule()
    },
    finish() {
      flush()

      if (points.length > 0) {
        paint(session.finish())
      }

      return points.slice()
    },
    clear() {
      if (!isNil(timer)) {
        clearTimeout(timer)
        timer = null
      }

      pending.length = 0

      if (!isNil(dirty)) {
        renderer.paintRegion({ rect: dirty })
      }

      dirty = null
    },
    previewMask() {
      return preview
    },
  }
}
