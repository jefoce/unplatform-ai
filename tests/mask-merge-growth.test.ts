import { describe, expect, it } from 'vitest'

import { changeRegion } from '@/server/tools/mask/change-region'
import { fitModelColour } from '@/server/tools/mask/colour-fit'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { buildFinalMask } from '@/server/tools/mask/post-process'
import { safeMarginPx } from '@/server/tools/mask/safe-margin'

const OPAQUE_ALPHA = 230

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface PixelsParams {
  width: number
  height: number
  pixel: (x: number, y: number) => [number, number, number, number]
}

interface MaskParams {
  width: number
  height: number
  rects: readonly Rect[]
}

interface Sprite {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, value))
}

function range(count: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    return index
  })
}

function rangeBetween(start: number, end: number): number[] {
  return Array.from({ length: end - start }, (_, offset) => {
    return start + offset
  })
}

function makePixels(params: PixelsParams): RgbaPixels {
  const { width, height, pixel } = params
  const data = Buffer.alloc(width * height * 4)

  for (const y of range(height)) {
    for (const x of range(width)) {
      const [r, g, b, a] = pixel(x, y)
      const offset = (y * width + x) * 4

      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = a
    }
  }

  return { data, width, height }
}

function rectMask(params: MaskParams): Uint8Array {
  const { width, height, rects } = params
  const mask = new Uint8Array(width * height)

  for (const rect of rects) {
    for (const y of rangeBetween(rect.y, rect.y + rect.height)) {
      for (const x of rangeBetween(rect.x, rect.x + rect.width)) {
        mask[y * width + x] = 255
      }
    }
  }

  return mask
}

const TWIG_WIDTH = 288
const TWIG_HEIGHT = 208
const TWIG_AREA = { x: 40, y: 44, width: 176, height: 120 }
const TWIG = { x: 110, y: 100, width: 146, height: 2 }

function twigBackground(x: number, y: number): [number, number, number] {
  return [30 + Math.round(x * 0.12), 34 + Math.round(y * 0.12), 42]
}

function twigSourcePixel(x: number, y: number): [number, number, number, number] {
  const [r, g, b] = twigBackground(x, y)

  return [r, g, b, 255]
}

function twigModelPixel(x: number, y: number): [number, number, number, number] {
  const [r, g, b] = twigBackground(x, y)
  const shade = inside(TWIG, x, y) ? 12 : 0

  return [clampChannel(r - shade), clampChannel(g - shade), clampChannel(b - shade), 255]
}

function twigSprite(): Sprite & { twig: Rect } {
  return {
    source: makePixels({ width: TWIG_WIDTH, height: TWIG_HEIGHT, pixel: twigSourcePixel }),
    model: makePixels({ width: TWIG_WIDTH, height: TWIG_HEIGHT, pixel: twigModelPixel }),
    area: rectMask({ width: TWIG_WIDTH, height: TWIG_HEIGHT, rects: [TWIG_AREA] }),
    twig: TWIG,
  }
}

const NOISE_AREA = { x: 50, y: 40, width: 60, height: 50 }

function noiseSourcePixel(x: number, y: number): [number, number, number, number] {
  return [60 + Math.round(x * 0.3), 64 + Math.round(y * 0.2), 80, 255]
}

function noiseModelPixel(x: number, y: number): [number, number, number, number] {
  const noise = ((x * 73 + y * 151) % 21) - 10

  return [
    clampChannel(60 + Math.round(x * 0.3) + noise),
    clampChannel(64 + Math.round(y * 0.2) + noise),
    clampChannel(80 + noise),
    255,
  ]
}

function noiseSprite(): Sprite {
  const width = 160
  const height = 120

  return {
    source: makePixels({ width, height, pixel: noiseSourcePixel }),
    model: makePixels({ width, height, pixel: noiseModelPixel }),
    area: rectMask({ width, height, rects: [NOISE_AREA] }),
  }
}

const PLACED_BOX = { x: 20, y: 20, width: 120, height: 80 }
const PLACED_AREA = { x: 35, y: 35, width: 60, height: 60 }
const PLACED_OBJECT = { x: 20, y: 40, width: 80, height: 40 }
const PLACED_WIDTH = 160
const PLACED_HEIGHT = 120

function placedBase(x: number, y: number): [number, number, number] {
  return [50 + Math.round(x * 0.2), 60 + Math.round(y * 0.2), 70]
}

function placedSourcePixel(x: number, y: number): [number, number, number, number] {
  const [r, g, b] = placedBase(x, y)

  return [r, g, b, 255]
}

function placedModelPixel(x: number, y: number): [number, number, number, number] {
  const [r, g, b] = placedBase(x, y)

  if (!inside(PLACED_BOX, x, y)) {
    return [r, g, b, 0]
  }

  if (inside(PLACED_OBJECT, x, y)) {
    return [clampChannel(r + 40), clampChannel(g + 40), clampChannel(b + 40), 255]
  }

  return [r, g, b, 255]
}

function placedSprite(): Sprite {
  return {
    source: makePixels({ width: PLACED_WIDTH, height: PLACED_HEIGHT, pixel: placedSourcePixel }),
    model: makePixels({ width: PLACED_WIDTH, height: PLACED_HEIGHT, pixel: placedModelPixel }),
    area: rectMask({ width: PLACED_WIDTH, height: PLACED_HEIGHT, rects: [PLACED_AREA] }),
  }
}

describe('mask change region growth', () => {
  it('keeps a thin twig crossing the area edge opaque', () => {
    const { source, model, area, twig } = twigSprite()

    fitModelColour({ source, model, area, isFullFrame: true, isGuide: true })

    const alpha = buildFinalMask({ source, model, area, isFullFrame: true })
    let total = 0
    let opaque = 0

    for (const [index, value] of alpha.entries()) {
      const x = index % TWIG_WIDTH
      const y = (index - x) / TWIG_WIDTH

      if (!inside(twig, x, y)) {
        continue
      }

      total += 1

      if (value >= OPAQUE_ALPHA) {
        opaque += 1
      }
    }

    expect(opaque / total).toBeGreaterThanOrEqual(0.95)
  })

  it('keeps growth inside the safe margin on a globally noisy model', () => {
    const { source, model, area } = noiseSprite()

    const margin = safeMarginPx({ area, width: source.width, height: source.height })
    const limit = margin + 2
    const region = changeRegion({ source, model, area, isFullFrame: true })
    let outside = 0

    for (const [index, value] of region.entries()) {
      if (value === 0) {
        continue
      }

      const x = index % source.width
      const y = (index - x) / source.width

      if (
        x < NOISE_AREA.x - limit ||
        x >= NOISE_AREA.x + NOISE_AREA.width + limit ||
        y < NOISE_AREA.y - limit ||
        y >= NOISE_AREA.y + NOISE_AREA.height + limit
      ) {
        outside += 1
      }
    }

    expect(outside).toBe(0)
  })

  it('clips growth to the placed box', () => {
    const { source, model, area } = placedSprite()

    const region = changeRegion({ source, model, area, isFullFrame: false })
    let minX = source.width

    for (const [index, value] of region.entries()) {
      if (value === 0) {
        continue
      }

      expect(model.data[index * 4 + 3] ?? 0).toBeGreaterThan(0)
      minX = Math.min(minX, index % source.width)
    }

    expect(minX).toBe(PLACED_BOX.x)
  })
})
