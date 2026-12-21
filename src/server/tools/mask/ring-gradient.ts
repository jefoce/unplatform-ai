import 'server-only'

import { isNil } from 'lodash-es'

import { deltaE76, type Lab, rgbToLab } from './color-lab'
import type { RgbaPixels } from './pixels'
import { byteAt } from './read-at'

const readByte = byteAt

interface GradientSum {
  total: number
  count: number
}

export interface GradientParams {
  pixels: RgbaPixels
  ring: Uint8Array
  width: number
  height: number
}

interface RingBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

interface RingBoundsParams {
  ring: Uint8Array
  width: number
  height: number
}

function ringBounds(params: RingBoundsParams): RingBounds | null {
  const { ring, width, height } = params
  let minX = width
  let maxX = -1
  let minY = height
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    const row = y * width

    for (let x = 0; x < width; x += 1) {
      if (readByte(ring, row + x) === 0) {
        continue
      }

      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }

  if (maxX < 0) {
    return null
  }

  return { minX, maxX, minY, maxY }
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
      readByte(pixels.data, offset),
      readByte(pixels.data, offset + 1),
      readByte(pixels.data, offset + 2),
    ])

    cache.set(index, lab)

    return lab
  }
}

interface RingRowParams {
  ring: Uint8Array
  width: number
  height: number
  labAt: (index: number) => Lab
  sum: GradientSum
  startX: number
  endX: number
  y: number
}

function accumulateRingRow(params: RingRowParams): void {
  const { ring, width, height, labAt, sum, startX, endX, y } = params

  for (let x = startX; x <= endX; x += 1) {
    const index = y * width + x
    const isRing = readByte(ring, index) !== 0

    if (x + 1 < width && (isRing || readByte(ring, index + 1) !== 0)) {
      sum.total += deltaE76(labAt(index), labAt(index + 1))
      sum.count += 1
    }

    if (y + 1 < height && (isRing || readByte(ring, index + width) !== 0)) {
      sum.total += deltaE76(labAt(index), labAt(index + width))
      sum.count += 1
    }
  }
}

export function meanRingGradient(params: GradientParams): number {
  const { ring, width, height } = params
  const labAt = labReader(params)
  const sum: GradientSum = { total: 0, count: 0 }
  const bounds = ringBounds({ ring, width, height })

  if (isNil(bounds)) {
    return 0
  }

  const startX = Math.max(0, bounds.minX - 1)
  const endX = Math.min(width - 1, bounds.maxX + 1)
  const startY = Math.max(0, bounds.minY - 1)
  const endY = Math.min(height - 1, bounds.maxY + 1)

  for (let y = startY; y <= endY; y += 1) {
    accumulateRingRow({ ring, width, height, labAt, sum, startX, endX, y })
  }

  if (sum.count === 0) {
    return 0
  }

  return sum.total / sum.count
}
