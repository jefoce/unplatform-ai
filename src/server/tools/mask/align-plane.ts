import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { ALIGN_DOWNSCALE_SIDE, ALIGN_SAMPLE_LIMIT } from './align-config'
import type { RgbaPixels } from './pixels'

export interface GrayPlane {
  gray: Float32Array
  valid: Uint8Array
  width: number
  height: number
}

export interface GrayBuildParams {
  image: RgbaPixels
  mask: Uint8Array | null
  width: number
  height: number
}

export interface Samples {
  x: Float64Array
  y: Float64Array
  source: Float64Array
}

export interface CenteredSamples {
  centered: Float64Array
  variance: number
}

export interface SampleBilinearParams {
  plane: GrayPlane
  x: number
  y: number
}

interface BlockAverage {
  luma: number
  isValid: boolean
}

interface BlockParams {
  image: RgbaPixels
  mask: Uint8Array | null
  width: number
  x0: number
  x1: number
  y0: number
  y1: number
}

interface SampleParams {
  sourcePlane: GrayPlane
  modelPlane: GrayPlane
}

const EMPTY_MASK = new Uint8Array(0)
const LOCAL_LUMA_RED = 0.2126
const LOCAL_LUMA_GREEN = 0.7152
const LOCAL_LUMA_BLUE = 0.0722

function averageBlock(params: BlockParams): BlockAverage {
  const { image, mask, width, x0, x1, y0, y1 } = params
  const data = image.data
  const hasMask = !isNil(mask)
  const maskValues = mask ?? EMPTY_MASK
  const total = (x1 - x0) * (y1 - y0)
  let sum = 0
  let alphaCount = 0
  let maskSum = 0

  for (let y = y0; y < y1; y += 1) {
    const rowIndex = y * width

    for (let x = x0; x < x1; x += 1) {
      const index = rowIndex + x
      const offset = index * 4

      if (Number(data[offset + 3]) !== 0) {
        sum +=
          LOCAL_LUMA_RED * Number(data[offset]) +
          LOCAL_LUMA_GREEN * Number(data[offset + 1]) +
          LOCAL_LUMA_BLUE * Number(data[offset + 2])

        alphaCount += 1
      }

      if (hasMask) {
        maskSum += Number(maskValues[index])
      }
    }
  }

  const isFullyOpaque = alphaCount === total
  const isOutsideMask = !hasMask || maskSum === 0
  const isValid = isFullyOpaque && isOutsideMask

  if (alphaCount === 0) {
    return { luma: 0, isValid }
  }

  return { luma: sum / alphaCount, isValid }
}

export function buildGrayPlane(params: GrayBuildParams): GrayPlane {
  const { image, mask, width, height } = params
  const ratio = Math.min(1, ALIGN_DOWNSCALE_SIDE / Math.max(width, height))
  const downWidth = Math.max(1, Math.round(width * ratio))
  const downHeight = Math.max(1, Math.round(height * ratio))
  const gray = new Float32Array(downWidth * downHeight)
  const valid = new Uint8Array(downWidth * downHeight)
  const sx = width / downWidth
  const sy = height / downHeight

  for (let downY = 0; downY < downHeight; downY += 1) {
    const y0 = Math.floor(downY * sy)
    const y1 = Math.max(y0 + 1, Math.min(height, Math.floor((downY + 1) * sy)))

    for (let downX = 0; downX < downWidth; downX += 1) {
      const x0 = Math.floor(downX * sx)
      const x1 = Math.max(x0 + 1, Math.min(width, Math.floor((downX + 1) * sx)))
      const block = averageBlock({ image, mask, width, x0, x1, y0, y1 })
      const index = downY * downWidth + downX

      const validFlag = block.isValid ? 1 : 0

      gray[index] = block.luma
      valid[index] = validFlag
    }
  }

  return { gray, valid, width: downWidth, height: downHeight }
}

export function sampleBilinear(params: SampleBilinearParams): number {
  const { plane, x, y } = params
  const cx = clamp(x, 0, plane.width - 1)
  const cy = clamp(y, 0, plane.height - 1)
  const x0 = Math.floor(cx)
  const y0 = Math.floor(cy)
  const x1 = Math.min(x0 + 1, plane.width - 1)
  const y1 = Math.min(y0 + 1, plane.height - 1)
  const fx = cx - x0
  const fy = cy - y0
  const a = plane.gray[y0 * plane.width + x0] ?? 0
  const b = plane.gray[y0 * plane.width + x1] ?? 0
  const c = plane.gray[y1 * plane.width + x0] ?? 0
  const d = plane.gray[y1 * plane.width + x1] ?? 0

  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
}

export function collectSamples(params: SampleParams): Samples {
  const { sourcePlane, modelPlane } = params
  const indices: number[] = []

  for (let index = 0; index < sourcePlane.valid.length; index += 1) {
    if ((sourcePlane.valid[index] ?? 0) === 1 && (modelPlane.valid[index] ?? 0) === 1) {
      indices.push(index)
    }
  }

  const target = Math.min(indices.length, ALIGN_SAMPLE_LIMIT)
  const sampleX = new Float64Array(target)
  const sampleY = new Float64Array(target)
  const sampleSource = new Float64Array(target)

  if (target === 0) {
    return { x: sampleX, y: sampleY, source: sampleSource }
  }

  for (let sample = 0; sample < target; sample += 1) {
    const index = indices[Math.floor((sample * indices.length) / target)] ?? 0

    sampleX[sample] = index % sourcePlane.width
    sampleY[sample] = Math.floor(index / sourcePlane.width)
    sampleSource[sample] = sourcePlane.gray[index] ?? 0
  }

  return { x: sampleX, y: sampleY, source: sampleSource }
}

export function centerSamples(source: Float64Array): CenteredSamples {
  const count = source.length
  let mean = 0

  for (let index = 0; index < count; index += 1) {
    mean += source[index] ?? 0
  }

  mean /= count

  const centered = new Float64Array(count)
  let variance = 0

  for (let index = 0; index < count; index += 1) {
    const value = (source[index] ?? 0) - mean

    centered[index] = value
    variance += value * value
  }

  return { centered, variance }
}
