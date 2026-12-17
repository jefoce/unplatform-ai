import { describe, expect, it } from 'vitest'

import { buildTintPixels, TINT } from '@/features/tools/mask/mask-raster'
import { isPixelatedScale } from '@/features/tools/mask/mask-renderer'

describe('mask renderer pixels', () => {
  it('tints one rect and keeps empty pixels transparent', () => {
    const mask = new Uint8Array([0, 255, 128, 255])

    const pixels = buildTintPixels({
      mask,
      maskWidth: 2,
      rect: { x: 0, y: 0, width: 2, height: 2 },
    })

    expect(Array.from(pixels)).toEqual([
      0,
      0,
      0,
      0,
      TINT[0],
      TINT[1],
      TINT[2],
      TINT[3],
      TINT[0],
      TINT[1],
      TINT[2],
      Math.round((128 / 255) * TINT[3]),
      TINT[0],
      TINT[1],
      TINT[2],
      TINT[3],
    ])
  })

  it('builds only the requested region', () => {
    const mask = new Uint8Array(16).fill(255)

    const pixels = buildTintPixels({
      mask,
      maskWidth: 4,
      rect: { x: 1, y: 1, width: 2, height: 2 },
    })

    expect(pixels.length).toBe(16)
    expect(pixels[3]).toBe(TINT[3])
  })

  it('turns on pixelated rendering only above 1:1', () => {
    expect(isPixelatedScale(0.5)).toBe(false)
    expect(isPixelatedScale(1)).toBe(false)
    expect(isPixelatedScale(1.01)).toBe(true)
  })
})
