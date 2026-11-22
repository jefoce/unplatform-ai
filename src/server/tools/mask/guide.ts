import 'server-only'

import { isNil } from 'lodash-es'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { type NumberLabel, numberOverlay } from './guide-number'

const DIM_FACTOR = 0.3
const OUTLINE_PX = 2

interface GuideMask {
  png: Buffer
  color: string
}

export interface RenderMaskGuideParams {
  sourceFile: string
  masks: readonly GuideMask[]
}

interface ImageSize {
  width: number
  height: number
}

interface Rgb {
  red: number
  green: number
  blue: number
}

function hexToRgb(hex: string): Rgb {
  const value = hex.replace('#', '')

  return {
    red: Number.parseInt(value.slice(0, 2), 16),
    green: Number.parseInt(value.slice(2, 4), 16),
    blue: Number.parseInt(value.slice(4, 6), 16),
  }
}

interface MaskAtParams {
  png: Buffer
  size: ImageSize
}

async function maskAt(params: MaskAtParams): Promise<Uint8Array> {
  const { png, size } = params

  const { data } = await sharpQueue.run(() => {
    return sharp(png, SHARP_INPUT_OPTIONS)
      .greyscale()
      .resize({ width: size.width, height: size.height, fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return new Uint8Array(data)
}

/**
 * Turns the greyscale mask into 0/1 so overlap checks stay cheap.
 */
function thresholdMask(mask: Uint8Array): Uint8Array {
  const inside = new Uint8Array(mask.length)

  for (const [index, value] of mask.entries()) {
    if (value > 127) {
      inside[index] = 1
    }
  }

  return inside
}

interface CentroidParams {
  mask: Uint8Array
  size: ImageSize
}

interface Point {
  x: number
  y: number
}

function centroidOf(params: CentroidParams): Point {
  const { mask, size } = params
  let sumX = 0
  let sumY = 0
  let count = 0

  for (let y = 0; y < size.height; y += 1) {
    for (let x = 0; x < size.width; x += 1) {
      if ((mask[y * size.width + x] ?? 0) > 127) {
        sumX += x
        sumY += y
        count += 1
      }
    }
  }

  if (count === 0) {
    return { x: Math.round(size.width / 2), y: Math.round(size.height / 2) }
  }

  return { x: Math.round(sumX / count), y: Math.round(sumY / count) }
}

interface MaskedAtParams {
  masksInside: readonly Uint8Array[]
  index: number
}

function isMaskedAt(params: MaskedAtParams): boolean {
  const { masksInside, index } = params

  return masksInside.some((inside) => {
    return inside[index] === 1
  })
}

interface RegionEdgeParams {
  inside: Uint8Array
  size: ImageSize
  x: number
  y: number
}

function isRegionEdge(params: RegionEdgeParams): boolean {
  const { inside, size, x, y } = params

  for (let dy = -OUTLINE_PX; dy <= OUTLINE_PX; dy += 1) {
    for (let dx = -OUTLINE_PX; dx <= OUTLINE_PX; dx += 1) {
      const ny = y + dy
      const nx = x + dx

      if (ny < 0 || nx < 0 || ny >= size.height || nx >= size.width) {
        continue
      }

      if (inside[ny * size.width + nx] === 1) {
        return true
      }
    }
  }

  return false
}

interface DimOutsideParams {
  out: Buffer
  masksInside: readonly Uint8Array[]
  size: ImageSize
}

function dimOutside(params: DimOutsideParams): void {
  const { out, masksInside, size } = params

  for (let index = 0; index < size.width * size.height; index += 1) {
    if (isMaskedAt({ masksInside, index })) {
      continue
    }

    const offset = index * 3

    out[offset] = Math.round((out[offset] ?? 0) * DIM_FACTOR)
    out[offset + 1] = Math.round((out[offset + 1] ?? 0) * DIM_FACTOR)
    out[offset + 2] = Math.round((out[offset + 2] ?? 0) * DIM_FACTOR)
  }
}

interface OutlineRegionParams {
  out: Buffer
  inside: Uint8Array
  rgb: Rgb
  size: ImageSize
}

function outlineRegion(params: OutlineRegionParams): void {
  const { out, inside, rgb, size } = params

  for (let y = 0; y < size.height; y += 1) {
    for (let x = 0; x < size.width; x += 1) {
      if (inside[y * size.width + x] === 1) {
        continue
      }

      if (!isRegionEdge({ inside, size, x, y })) {
        continue
      }

      const offset = (y * size.width + x) * 3

      out[offset] = rgb.red
      out[offset + 1] = rgb.green
      out[offset + 2] = rgb.blue
    }
  }
}

/**
 * Dims everything outside the masks, outlines each region and numbers it.
 */
export async function renderMaskGuide(params: RenderMaskGuideParams): Promise<Buffer> {
  const { sourceFile, masks } = params

  const { data: rgb, info } = await sharpQueue.run(() => {
    return sharp(sourceFile, SHARP_INPUT_OPTIONS)
      .rotate()
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  const size = { width: info.width, height: info.height }
  const out = Buffer.from(rgb)

  const masksInside = await Promise.all(
    masks.map((mask) => {
      return maskAt({ png: mask.png, size }).then(thresholdMask)
    }),
  )

  const labels: NumberLabel[] = masks.map((mask, offset) => {
    const inside = masksInside[offset] ?? new Uint8Array(0)
    const center = centroidOf({ mask: inside, size })
    const number = String(offset + 1)

    return {
      x: center.x,
      y: center.y,
      text: number,
      color: mask.color,
      size: Math.max(24, Math.round(Math.min(size.width, size.height) * 0.08)),
    }
  })

  dimOutside({ out, masksInside, size })

  for (const [offset, mask] of masks.entries()) {
    const inside = masksInside[offset]

    if (isNil(inside)) {
      continue
    }

    outlineRegion({ out, inside, rgb: hexToRgb(mask.color), size })
  }

  const base = await sharpQueue.run(() => {
    return sharp(out, { raw: { width: size.width, height: size.height, channels: 3 } })
      .png()
      .toBuffer()
  })

  const overlay = numberOverlay(labels, size)

  return sharpQueue.run(() => {
    return sharp(base)
      .composite([{ input: overlay, top: 0, left: 0 }])
      .png()
      .toBuffer()
  })
}
