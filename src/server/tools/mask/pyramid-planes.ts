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

interface SampleParams {
  plane: Plane
  x: number
  y: number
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

function sampleClamped(params: SampleParams): number {
  const { plane, x, y } = params
  const px = Math.min(Math.max(x, 0), plane.width - 1)
  const py = Math.min(Math.max(y, 0), plane.height - 1)

  return plane.data[py * plane.width + px] ?? 0
}

function blur(plane: Plane): Plane {
  const horizontal = makePlane(plane.width, plane.height)

  for (let y = 0; y < plane.height; y += 1) {
    for (let x = 0; x < plane.width; x += 1) {
      let sum = 0

      for (let tap = -KERNEL_RADIUS; tap <= KERNEL_RADIUS; tap += 1) {
        sum += (KERNEL[tap + KERNEL_RADIUS] ?? 0) * sampleClamped({ plane, x: x + tap, y })
      }

      horizontal.data[y * plane.width + x] = sum / KERNEL_SUM
    }
  }

  const vertical = makePlane(plane.width, plane.height)

  for (let y = 0; y < plane.height; y += 1) {
    for (let x = 0; x < plane.width; x += 1) {
      let sum = 0

      for (let tap = -KERNEL_RADIUS; tap <= KERNEL_RADIUS; tap += 1) {
        sum +=
          (KERNEL[tap + KERNEL_RADIUS] ?? 0) * sampleClamped({ plane: horizontal, x, y: y + tap })
      }

      vertical.data[y * plane.width + x] = sum / KERNEL_SUM
    }
  }

  return vertical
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

  for (let y = 0; y < height; y += 1) {
    const sourceY = y * 0.5
    const y0 = Math.min(Math.floor(sourceY), plane.height - 1)
    const y1 = Math.min(y0 + 1, plane.height - 1)
    const fy = sourceY - y0

    for (let x = 0; x < width; x += 1) {
      const sourceX = x * 0.5
      const x0 = Math.min(Math.floor(sourceX), plane.width - 1)
      const x1 = Math.min(x0 + 1, plane.width - 1)
      const fx = sourceX - x0

      const top =
        (plane.data[y0 * plane.width + x0] ?? 0) * (1 - fx) +
        (plane.data[y0 * plane.width + x1] ?? 0) * fx

      const bottom =
        (plane.data[y1 * plane.width + x0] ?? 0) * (1 - fx) +
        (plane.data[y1 * plane.width + x1] ?? 0) * fx

      out.data[y * width + x] = top * (1 - fy) + bottom * fy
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
