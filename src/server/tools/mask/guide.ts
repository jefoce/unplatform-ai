import 'server-only'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { type NumberLabel, numberOverlay } from './guide-number'
import { readMaskRaw } from './pixels'

const OUTLINE_RATIO = 0.005
const OUTLINE_MIN_PX = 3
const TINT_ALPHA = 0.15
const NUMBER_SIZE_RATIO = 0.08
const RED = { red: 255, green: 0, blue: 0 }

interface GuideArea {
  png: Buffer
  color: string
}

export interface RenderMaskGuideParams {
  sourceFile: string
  areas: readonly GuideArea[]
}

export interface MaskGuideImages {
  source: Buffer
  guide: Buffer
}

interface ImageSize {
  width: number
  height: number
}

interface Point {
  x: number
  y: number
}

interface CentroidParams {
  mask: Uint8Array
  size: ImageSize
}

interface RegionEdgeParams {
  inside: Uint8Array
  size: ImageSize
  x: number
  y: number
  outlinePx: number
}

interface TintRegionParams {
  out: Buffer
  inside: Uint8Array
  size: ImageSize
}

interface OutlineRegionParams {
  out: Buffer
  inside: Uint8Array
  size: ImageSize
  outlinePx: number
}

/**
 * Width of the red outline, about half a percent of the short side.
 */
function outlinePxOf(size: ImageSize): number {
  return Math.max(OUTLINE_MIN_PX, Math.round(Math.min(size.width, size.height) * OUTLINE_RATIO))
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

function isRegionEdge(params: RegionEdgeParams): boolean {
  const { inside, size, x, y, outlinePx } = params

  for (let dy = -outlinePx; dy <= outlinePx; dy += 1) {
    for (let dx = -outlinePx; dx <= outlinePx; dx += 1) {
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

/**
 * Lays a light red tint inside one area, leaving the rest of the source as is.
 */
function tintRegion(params: TintRegionParams): void {
  const { out, inside, size } = params

  for (let index = 0; index < size.width * size.height; index += 1) {
    if (inside[index] !== 1) {
      continue
    }

    const offset = index * 3

    out[offset] = Math.round((out[offset] ?? 0) * (1 - TINT_ALPHA) + RED.red * TINT_ALPHA)
    out[offset + 1] = Math.round((out[offset + 1] ?? 0) * (1 - TINT_ALPHA) + RED.green * TINT_ALPHA)
    out[offset + 2] = Math.round((out[offset + 2] ?? 0) * (1 - TINT_ALPHA) + RED.blue * TINT_ALPHA)
  }
}

/**
 * Draws the red outline just outside one area.
 */
function outlineRegion(params: OutlineRegionParams): void {
  const { out, inside, size, outlinePx } = params

  for (let y = 0; y < size.height; y += 1) {
    for (let x = 0; x < size.width; x += 1) {
      if (inside[y * size.width + x] === 1) {
        continue
      }

      if (!isRegionEdge({ inside, size, x, y, outlinePx })) {
        continue
      }

      const offset = (y * size.width + x) * 3

      out[offset] = RED.red
      out[offset + 1] = RED.green
      out[offset + 2] = RED.blue
    }
  }
}

/**
 * Clean source plus a full-brightness map of the areas, each tinted and
 * outlined in red and numbered.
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

  const outlinePx = outlinePxOf(size)

  for (const inside of masks) {
    tintRegion({ out, inside, size })
    outlineRegion({ out, inside, size, outlinePx })
  }

  const guideBase = await sharpQueue.run(() => {
    return sharp(out, { raw: { width: size.width, height: size.height, channels: 3 } })
      .png()
      .toBuffer()
  })

  const overlay = numberOverlay(labels, size)

  const guide = await sharpQueue.run(() => {
    return sharp(guideBase)
      .composite([{ input: overlay, top: 0, left: 0 }])
      .png()
      .toBuffer()
  })

  const source = await sharpQueue.run(() => {
    return sharp(rgb, { raw: { width: size.width, height: size.height, channels: 3 } })
      .png()
      .toBuffer()
  })

  return { source, guide }
}
