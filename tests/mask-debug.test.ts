import { describe, expect, it } from 'vitest'

import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { buildFinalMaskDebug } from '@/server/tools/mask/post-process'

const SIZE = 100
const AREA = { x: 30, y: 30, width: 40, height: 40 }

function pixelsWith(lift: boolean): RgbaPixels {
  const data = Buffer.alloc(SIZE * SIZE * 4)

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const offset = (y * SIZE + x) * 4
      const frame =
        lift && x >= 28 && x < 72 && y >= 28 && y < 72 && (x < 30 || x >= 70 || y < 30 || y >= 70)
      const value = frame ? 140 : 100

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

describe('mask debug numbers', () => {
  it('reports the safe margin, the growth band and the small feather', () => {
    const debug = buildFinalMaskDebug({
      source: pixelsWith(false),
      model: pixelsWith(false),
      area: areaMask(),
      isFullFrame: true,
    })

    expect(debug.marginPx).toBe(8)
    expect(debug.grownPx).toBe(10)
    expect(debug.featherPx).toBe(3)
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
