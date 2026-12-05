import 'server-only'

import { isNil } from 'lodash-es'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { type NumberLabel, numberOverlay } from './guide-number'
import { readMaskRaw } from './pixels'
import { prefillSource } from './prefill'

const DIM_FACTOR = 0.4
const OUTLINE_PX = 2
const NUMBER_SIZE_RATIO = 0.08

interface GuideArea {
  png: Buffer
  color: string
  refFile: string | null
}

export interface RenderMaskGuideParams {
  sourceFile: string
  areas: readonly GuideArea[]
}

export interface MaskGuideImages {
  prefilled: Buffer
  guide: Buffer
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
 * Prefilled source plus a map of the areas: dimmed outside, outlined and
 * numbered in each area color.
 */
export async function renderMaskGuide(params: RenderMaskGuideParams): Promise<MaskGuideImages> {
  const { sourceFile, areas } = params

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

  const masks = await Promise.all(
    areas.map((area) => {
      return readMaskRaw({ png: area.png, width: size.width, height: size.height }).then(
        thresholdMask,
      )
    }),
  )

  const labels: NumberLabel[] = areas.map((area, offset) => {
    const inside = masks[offset] ?? new Uint8Array(0)
    const center = centroidOf({ mask: inside, size })

    return {
      x: center.x,
      y: center.y,
      text: String(offset + 1),
      color: area.color,
      size: Math.max(24, Math.round(Math.min(size.width, size.height) * NUMBER_SIZE_RATIO)),
    }
  })

  dimOutside({ out, masksInside: masks, size })

  for (const [offset, area] of areas.entries()) {
    const inside = masks[offset]

    if (isNil(inside)) {
      continue
    }

    outlineRegion({ out, inside, rgb: hexToRgb(area.color), size })
  }

  const base = await sharpQueue.run(() => {
    return sharp(out, { raw: { width: size.width, height: size.height, channels: 3 } })
      .png()
      .toBuffer()
  })

  const overlay = numberOverlay(labels, size)

  const guide = await sharpQueue.run(() => {
    return sharp(base)
      .composite([{ input: overlay, top: 0, left: 0 }])
      .png()
      .toBuffer()
  })

  const prefilled = await prefillSource({ sourceFile, areas })

  return { prefilled, guide }
}
