import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { deltaE76, type Lab, rgbToLab } from './color-lab'
import type { RgbaPixels } from './pixels'
import { seamRingMask } from './seam-ring'

export interface SeamMetricParams {
  composite: RgbaPixels
  source: RgbaPixels
  mask: Uint8Array
  ringPx: number
}

interface GradientParams {
  pixels: RgbaPixels
  ring: Uint8Array
  width: number
  height: number
}

function labReader(params: GradientParams): (index: number) => Lab {
  const { pixels } = params
  const cache = new Map<number, Lab>()

  return (index: number): Lab => {
    const cached = cache.get(index)

    if (!isNil(cached)) {
      return cached
    }

    const offset = index * 4

    const lab = rgbToLab([
      pixels.data[offset] ?? 0,
      pixels.data[offset + 1] ?? 0,
      pixels.data[offset + 2] ?? 0,
    ])

    cache.set(index, lab)

    return lab
  }
}

interface GradientSum {
  total: number
  count: number
}

interface AddPairParams {
  sum: GradientSum
  ring: Uint8Array
  labAt: (index: number) => Lab
  index: number
  neighbor: number
}

function addPair(params: AddPairParams): void {
  const { sum, ring, labAt, index, neighbor } = params

  if ((ring[index] ?? 0) === 0 && (ring[neighbor] ?? 0) === 0) {
    return
  }

  sum.total += deltaE76(labAt(index), labAt(neighbor))
  sum.count += 1
}

function meanRingGradient(params: GradientParams): number {
  const { ring, width, height } = params
  const labAt = labReader(params)
  const sum: GradientSum = { total: 0, count: 0 }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if (x + 1 < width) {
        addPair({ sum, ring, labAt, index, neighbor: index + 1 })
      }

      if (y + 1 < height) {
        addPair({ sum, ring, labAt, index, neighbor: index + width })
      }
    }
  }

  if (sum.count === 0) {
    return 0
  }

  return sum.total / sum.count
}

/**
 * Mean Lab gradient in the edge ring of the composite minus the same
 * gradient in the source. Content edges and texture cancel, a leftover seam
 * does not.
 */
export function measureSeam(params: SeamMetricParams): number {
  const { composite, source, mask, ringPx } = params
  const { width, height } = composite
  const ring = seamRingMask({ mask, width, height, ringPx })

  if (isEmpty(ring)) {
    return 0
  }

  const compositeGradient = meanRingGradient({ pixels: composite, ring, width, height })
  const sourceGradient = meanRingGradient({ pixels: source, ring, width, height })

  return Math.max(0, compositeGradient - sourceGradient)
}
