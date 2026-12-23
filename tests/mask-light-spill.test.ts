import { describe, expect, it } from 'vitest'

import { spreadLight } from '@/server/tools/mask/light-spill'
import type { RgbaPixels } from '@/server/tools/mask/pixels'

import {
  countSpreadOutsideRegion,
  maxBorderLine,
  maxRingTint,
  maxSpanStep,
} from './helpers/mask-light-metrics'
import {
  type Color,
  compositeScene,
  glowAt,
  inside,
  lightColor,
  plainSource,
  type Rect,
} from './helpers/mask-light-scene'

interface TexturedParams {
  width: number
  x: number
  y: number
}

interface SolidRgbaParams {
  width: number
  height: number
  r: number
  g: number
  b: number
}

function solidRgba(params: SolidRgbaParams): RgbaPixels {
  const { width, height, r, g, b } = params
  const data = Buffer.alloc(width * height * 4)

  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = r
    data[offset + 1] = g
    data[offset + 2] = b
    data[offset + 3] = 255
  }

  return { data, width, height }
}

function assertEmptyAreaKeepsBase(): void {
  const width = 64
  const height = 48
  const source = solidRgba({ width, height, r: 120, g: 130, b: 140 })
  const model = solidRgba({ width, height, r: 200, g: 60, b: 50 })
  const base = Buffer.alloc(width * height * 4, 17)
  const area = new Uint8Array(width * height)
  const alpha = new Uint8Array(width * height).fill(255)

  const result = spreadLight({
    source,
    model,
    base,
    area,
    alpha,
    width,
    height,
    marginPx: 4,
    bandPx: 4,
  })

  expect(result.state).toBe('unchanged')
  expect(result.pixels.equals(base)).toBe(true)
}

function texturedPixel(params: TexturedParams): Color {
  const { width, x, y } = params
  const base = plainSource(width, x)
  const noise = (x + y) % 2 === 0 ? 30 : -30

  return { r: base.r + noise, g: base.g + noise, b: base.b + noise }
}

async function assertStepAtMaskEdge(): Promise<void> {
  const width = 640
  const height = 480
  const mask: Rect = { x: 240, y: 160, width: 160, height: 160 }

  const result = await compositeScene({
    width,
    height,
    mask,
    source: (x) => {
      return plainSource(width, x)
    },
    model: (x, y) => {
      return lightColor({ width, x, y, mask, amplitude: 55, falloff: 50 })
    },
  })

  const step = maxSpanStep({
    data: result.composite.data,
    width,
    y: mask.y + Math.round(mask.height / 2),
    xStart: mask.x + mask.width,
    xEnd: width,
    span: 12,
  })

  expect(step).toBeLessThanOrEqual(12)
}

async function assertNoObjectGlow(): Promise<void> {
  const width = 320
  const height = 240
  const mask: Rect = { x: 90, y: 70, width: 80, height: 80 }
  const object: Rect = { x: 140, y: 95, width: 60, height: 30 }

  const result = await compositeScene({
    width,
    height,
    mask,
    source: (x, y) => {
      return texturedPixel({ width, x, y })
    },
    model: (x, y) => {
      if (inside(object, x, y)) {
        return { r: 251, g: 2, b: 1 }
      }

      const base = texturedPixel({ width, x, y })
      const glow = glowAt({ mask, x, y, amplitude: 45, falloff: 40 })

      return { r: base.r + glow, g: base.g + glow, b: base.b + glow }
    },
  })

  const tint = maxRingTint({
    composite: result.composite,
    source: result.source,
    mask,
    object,
    limit: 6,
  })

  const debug = result.debug

  if (debug === null) {
    throw new Error('mask guide composite did not report its final mask')
  }

  const spread = countSpreadOutsideRegion({
    composite: result.composite,
    source: result.source,
    finalAlpha: debug.alpha,
    mask,
    marginPx: debug.marginPx,
  })

  expect(tint).toBeLessThanOrEqual(4)
  expect(spread).toBeGreaterThan(0)
}

async function assertNoBorderLine(): Promise<void> {
  const width = 480
  const height = 360
  const mask: Rect = { x: 320, y: 120, width: 160, height: 120 }

  const result = await compositeScene({
    width,
    height,
    mask,
    source: (x) => {
      return plainSource(width, x)
    },
    model: (x, y) => {
      return lightColor({ width, x, y, mask, amplitude: 50, falloff: 45 })
    },
  })

  const step = maxSpanStep({
    data: result.composite.data,
    width,
    y: mask.y + Math.round(mask.height / 2),
    xStart: mask.x - 100,
    xEnd: mask.x,
    span: 12,
  })

  const borderLine = maxBorderLine({
    data: result.composite.data,
    width,
    yStart: mask.y,
    yEnd: mask.y + mask.height,
  })

  expect(step).toBeLessThanOrEqual(12)
  expect(borderLine).toBeLessThanOrEqual(6)
}

async function assertTransparentStaysTransparent(startX: number): Promise<void> {
  const width = 320
  const height = 240
  const mask: Rect = { x: 80, y: 70, width: 100, height: 100 }

  const result = await compositeScene({
    width,
    height,
    mask,
    source: (x) => {
      const base = plainSource(width, x)

      return x >= startX ? { ...base, a: 0 } : base
    },
    model: (x, y) => {
      return lightColor({ width, x, y, mask, amplitude: 50, falloff: 40 })
    },
  })

  let remainingOpaque = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = startX; x < width; x += 1) {
      const offset = (y * width + x) * 4

      expect(result.source.data[offset + 3]).toBe(0)

      if (result.composite.data[offset + 3] !== 0) {
        remainingOpaque += 1
      }
    }
  }

  expect(remainingOpaque).toBe(0)
  expect(result.report).toMatchObject({ blending: 'natural', light: 'spread' })
}

describe('mask natural light spill', () => {
  it('returns the old composite unchanged for an empty area', () => {
    assertEmptyAreaKeepsBase()
  })

  it('keeps the step over 12 px at the mask edge at most 12 levels', async () => {
    await assertStepAtMaskEdge()
  }, 30_000)

  it('leaves no colored glow around a flat object crossing the mask edge', async () => {
    await assertNoObjectGlow()
  }, 30_000)

  it('leaves no line at a photo border touched by the mask', async () => {
    await assertNoBorderLine()
  }, 30_000)

  it('keeps transparent source pixels transparent', async () => {
    await assertTransparentStaysTransparent(230)
  }, 30_000)

  it('keeps transparent source pixels over the mask and light reach transparent', async () => {
    await assertTransparentStaysTransparent(170)
  }, 30_000)
})
