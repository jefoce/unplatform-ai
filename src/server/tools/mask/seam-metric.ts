import 'server-only'

import { type Lab, rgbToLab } from './color-lab'
import type { RgbaPixels } from './pixels'

export interface SeamMetricParams {
  composite: RgbaPixels
  source: RgbaPixels
  mask: Uint8Array
  ringPx: number
}

interface LabPointParams {
  pixels: RgbaPixels
  x: number
  y: number
}

interface PairParams {
  left: Lab
  right: Lab
  sourceLeft: Lab
  sourceRight: Lab
}

interface InsideParams {
  mask: Uint8Array
  width: number
  x: number
  y: number
}

function labAt(params: LabPointParams): Lab {
  const { pixels, x, y } = params
  const offset = (y * pixels.width + x) * 4

  return rgbToLab([
    pixels.data[offset] ?? 0,
    pixels.data[offset + 1] ?? 0,
    pixels.data[offset + 2] ?? 0,
  ])
}

function pairStep(params: PairParams): number {
  const { left, right, sourceLeft, sourceRight } = params

  const dl = (left.l - right.l - (sourceLeft.l - sourceRight.l)) ** 2
  const da = (left.a - right.a - (sourceLeft.a - sourceRight.a)) ** 2
  const db = (left.b - right.b - (sourceLeft.b - sourceRight.b)) ** 2

  return Math.sqrt(dl + da + db)
}

function isInside(params: InsideParams): boolean {
  const { mask, width, x, y } = params

  return (mask[y * width + x] ?? 0) > 0
}

/**
 * Mean jump of the composite-minus-source colour field across the mask edge,
 * in Lab vector units. Smooth bands have no jump at the boundary, while a
 * hard cut measures the full edit difference.
 */
export function measureSeam(params: SeamMetricParams): number {
  const { composite, source, mask } = params
  const { width, height } = composite
  let total = 0
  let count = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isHere = isInside({ mask, width, x, y })

      if (x + 1 < width && isInside({ mask, width, x: x + 1, y }) !== isHere) {
        const left = labAt({ pixels: composite, x, y })
        const right = labAt({ pixels: composite, x: x + 1, y })
        const sourceLeft = labAt({ pixels: source, x, y })
        const sourceRight = labAt({ pixels: source, x: x + 1, y })

        total += pairStep({ left, right, sourceLeft, sourceRight })

        count += 1
      }

      if (y + 1 < height && isInside({ mask, width, x, y: y + 1 }) !== isHere) {
        const left = labAt({ pixels: composite, x, y })
        const right = labAt({ pixels: composite, x, y: y + 1 })
        const sourceLeft = labAt({ pixels: source, x, y })
        const sourceRight = labAt({ pixels: source, x, y: y + 1 })

        total += pairStep({ left, right, sourceLeft, sourceRight })

        count += 1
      }
    }
  }

  if (count === 0) {
    return 0
  }

  return total / count
}
