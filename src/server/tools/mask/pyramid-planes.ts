import 'server-only'

import type { RgbaPixels } from './pixels'

const MAX_LEVELS = 6
const MIN_LEVEL_PX = 4
const KERNEL = [1, 4, 6, 4, 1] as const
const KERNEL_SUM = 16
const KERNEL_RADIUS = 2

export interface Plane {
  width: number
  height: number
  data: Float32Array
}

interface UpsampleParams {
  plane: Plane
  width: number
  height: number
}

export function makePlane(width: number, height: number): Plane {
  return { width, height, data: new Float32Array(width * height) }
}

export function levelsFor(width: number, height: number): number {
  let levels = 1
  let levelWidth = width
  let levelHeight = height

  while (
    levels < MAX_LEVELS &&
    Math.ceil(levelWidth / 2) >= MIN_LEVEL_PX &&
    Math.ceil(levelHeight / 2) >= MIN_LEVEL_PX
  ) {
    levelWidth = Math.ceil(levelWidth / 2)
    levelHeight = Math.ceil(levelHeight / 2)
    levels += 1
  }

  return levels
}

export function channelPlane(model: RgbaPixels, channel: number): Plane {
  const { width, height, data } = model
  const plane = makePlane(width, height)

  for (let index = 0; index < width * height; index += 1) {
    plane.data[index] = data[index * 4 + channel] ?? 0
  }

  return plane
}

function blurHorizontalPlane(plane: Plane): Plane {
  const { width, height, data } = plane
  const out = makePlane(width, height)
  const target = out.data

  for (let y = 0; y < height; y += 1) {
    const row = y * width

    for (let x = 0; x < width; x += 1) {
      const xm2 = Math.max(0, x - KERNEL_RADIUS)
      const xm1 = Math.max(0, x - 1)
      const xp1 = Math.min(width - 1, x + 1)
      const xp2 = Math.min(width - 1, x + KERNEL_RADIUS)
      let sum = 0

      sum += KERNEL[0] * (data[row + xm2] ?? 0)
      sum += KERNEL[1] * (data[row + xm1] ?? 0)
      sum += KERNEL[2] * (data[row + x] ?? 0)
      sum += KERNEL[3] * (data[row + xp1] ?? 0)
      sum += KERNEL[4] * (data[row + xp2] ?? 0)
      target[row + x] = sum / KERNEL_SUM
    }
  }

  return out
}

function blurVerticalPlane(plane: Plane): Plane {
  const { width, height, data } = plane
  const out = makePlane(width, height)
  const target = out.data

  for (let y = 0; y < height; y += 1) {
    const ym2 = Math.max(0, y - KERNEL_RADIUS) * width
    const ym1 = Math.max(0, y - 1) * width
    const yp1 = Math.min(height - 1, y + 1) * width
    const yp2 = Math.min(height - 1, y + KERNEL_RADIUS) * width
    const row = y * width

    for (let x = 0; x < width; x += 1) {
      let sum = 0

      sum += KERNEL[0] * (data[ym2 + x] ?? 0)
      sum += KERNEL[1] * (data[ym1 + x] ?? 0)
      sum += KERNEL[2] * (data[row + x] ?? 0)
      sum += KERNEL[3] * (data[yp1 + x] ?? 0)
      sum += KERNEL[4] * (data[yp2 + x] ?? 0)
      target[row + x] = sum / KERNEL_SUM
    }
  }

  return out
}

function blur(plane: Plane): Plane {
  return blurVerticalPlane(blurHorizontalPlane(plane))
}

function downsample(plane: Plane): Plane {
  const blurred = blur(plane)
  const width = Math.ceil(plane.width / 2)
  const height = Math.ceil(plane.height / 2)
  const out = makePlane(width, height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      out.data[y * width + x] = blurred.data[y * 2 * plane.width + x * 2] ?? 0
    }
  }

  return out
}

/**
 * Bilinear expansion on the even-sample grid the downsample uses.
 */
export function upsample(params: UpsampleParams): Plane {
  const { plane, width, height } = params
  const out = makePlane(width, height)
  const source = plane.data
  const target = out.data

  for (let y = 0; y < height; y += 1) {
    const sourceY = y * 0.5
    const y0 = Math.min(Math.floor(sourceY), plane.height - 1)
    const y1 = Math.min(y0 + 1, plane.height - 1)
    const fy = sourceY - y0
    const invY = 1 - fy
    const row0 = y0 * plane.width
    const row1 = y1 * plane.width
    const targetRow = y * width

    for (let x = 0; x < width; x += 1) {
      const sourceX = x * 0.5
      const x0 = Math.min(Math.floor(sourceX), plane.width - 1)
      const x1 = Math.min(x0 + 1, plane.width - 1)
      const fx = sourceX - x0
      const invX = 1 - fx
      const top = (source[row0 + x0] ?? 0) * invX + (source[row0 + x1] ?? 0) * fx
      const bottom = (source[row1 + x0] ?? 0) * invX + (source[row1 + x1] ?? 0) * fx

      target[targetRow + x] = top * invY + bottom * fy
    }
  }

  return out
}

export function gaussianPyramid(plane: Plane, levels: number): Plane[] {
  const pyramid = [plane]

  for (let level = 1; level < levels; level += 1) {
    pyramid.push(downsample(pyramid[level - 1] as Plane))
  }

  return pyramid
}

export function addPlanes(first: Plane, second: Plane): Plane {
  const out = makePlane(first.width, first.height)

  for (let index = 0; index < out.data.length; index += 1) {
    out.data[index] = (first.data[index] ?? 0) + (second.data[index] ?? 0)
  }

  return out
}
