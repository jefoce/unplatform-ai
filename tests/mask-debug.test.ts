import { describe, expect, it } from 'vitest'

import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { buildFinalMaskDebug } from '@/server/tools/mask/post-process'

const SIZE = 100
const AREA = { x: 30, y: 30, width: 40, height: 40 }
const BASE_VALUE = 100
const FRAME_VALUE = 140

function isFramePixel(x: number, y: number): boolean {
  if (x < 28 || x >= 72 || y < 28 || y >= 72) {
    return false
  }

  return x < 30 || x >= 70 || y < 30 || y >= 70
}

function pixelsWith(isLift: boolean): RgbaPixels {
  const data = Buffer.alloc(SIZE * SIZE * 4)

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const offset = (y * SIZE + x) * 4
      let value = BASE_VALUE

      if (isLift && isFramePixel(x, y)) {
        value = FRAME_VALUE
      }

      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return { data, width: SIZE, height: SIZE }
}

function areaMask(): Uint8Array {
  const mask = new Uint8Array(SIZE * SIZE)

  for (let y = AREA.y; y < AREA.y + AREA.height; y += 1) {
    for (let x = AREA.x; x < AREA.x + AREA.width; x += 1) {
      mask[y * SIZE + x] = 255
    }
  }

  return mask
}

function transitionWidth(alpha: Uint8Array, y: number): number {
  let count = 0

  for (let x = AREA.x - 10; x < AREA.x + 10; x += 1) {
    const value = alpha[y * SIZE + x] ?? 0

    if (value > 0 && value < 255) {
      count += 1
    }
  }

  return count
}

describe('mask debug numbers', () => {
  it('applies the reported feather width inside the confined branch', () => {
    const debug = buildFinalMaskDebug({
      source: pixelsWith(false),
      model: pixelsWith(false),
      area: areaMask(),
      isFullFrame: true,
    })

    expect(debug.featherPx).toBeLessThanOrEqual(24)
    // Smoothstep is 0 on the region boundary and 255 at the inner band edge.
    expect(transitionWidth(debug.alpha, 50)).toBe(debug.featherPx - 2)
  })

  it('reports the safe margin, the growth band and the confined feather', () => {
    const debug = buildFinalMaskDebug({
      source: pixelsWith(false),
      model: pixelsWith(false),
      area: areaMask(),
      isFullFrame: true,
    })

    expect(debug.marginPx).toBe(8)
    expect(debug.grownPx).toBe(10)
    expect(debug.featherPx).toBe(8)
    expect(debug.fallbacks).toBe(0)
    expect(debug.alpha.length).toBe(SIZE * SIZE)
    expect(debug.region.length).toBe(SIZE * SIZE)
  })

  it('keeps a change crossing the area edge in the region', () => {
    const debug = buildFinalMaskDebug({
      source: pixelsWith(false),
      model: pixelsWith(true),
      area: areaMask(),
      isFullFrame: true,
    })

    expect(debug.region[50 * SIZE + 29]).toBeGreaterThan(0)
  })
})
