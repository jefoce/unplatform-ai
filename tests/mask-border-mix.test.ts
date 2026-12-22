import { describe, expect, it } from 'vitest'

import {
  maskBorderBandPx,
  mixMaskBorder,
  type MixMaskBorderParams,
} from '@/server/tools/mask/border-mix'

import {
  channelAt,
  mixExpectedChannel,
  type RgbaColor,
  solidPixels,
} from './helpers/mask-border-fixture'
import { maskInwardDistances } from './helpers/mask-inward-distance'

const SOURCE: RgbaColor = [20, 40, 60, 255]
const BASE: RgbaColor = [220, 200, 180, 255]

interface MixFixture {
  width: number
  height: number
  alpha: Uint8Array
  params: MixMaskBorderParams
  out: Buffer
}

function mixFixture(width: number, height: number, alpha: Uint8Array, bandPx: number): MixFixture {
  const source = solidPixels({ width, height, color: SOURCE })
  const base = solidPixels({ width, height, color: BASE })

  return {
    width,
    height,
    alpha,
    params: { source, base: base.data, alpha, width, height, bandPx },
    out: mixMaskBorder({ source, base: base.data, alpha, width, height, bandPx }),
  }
}

function filledAlpha(width: number, height: number, value: number): Uint8Array {
  return new Uint8Array(width * height).fill(value)
}

function innerAlpha(width: number, height: number, margin: number): Uint8Array {
  const alpha = new Uint8Array(width * height)

  for (let y = margin; y < height - margin; y += 1) {
    for (let x = margin; x < width - margin; x += 1) {
      alpha[y * width + x] = 255
    }
  }

  return alpha
}

describe('mask border band width', () => {
  it('follows the short-side ratio floor and margin cap', () => {
    expect(maskBorderBandPx({ shortSide: 100, marginPx: 100 })).toBe(16)
    expect(maskBorderBandPx({ shortSide: 500, marginPx: 100 })).toBe(16)
    expect(maskBorderBandPx({ shortSide: 1000, marginPx: 100 })).toBe(30)
    expect(maskBorderBandPx({ shortSide: 500, marginPx: 8 })).toBe(8)
    expect(maskBorderBandPx({ shortSide: 500, marginPx: 1 })).toBe(1)
  })

  it('returns zero for zero and non-finite inputs', () => {
    expect(maskBorderBandPx({ shortSide: 0, marginPx: 8 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: -5, marginPx: 8 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: 100, marginPx: 0 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: 100, marginPx: -2 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: Number.NaN, marginPx: 8 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: 100, marginPx: Number.POSITIVE_INFINITY })).toBe(0)
  })
})

describe('mask border mix', () => {
  it('returns the base bytes for disabled bands', () => {
    for (const bandPx of [0, 1, -3]) {
      const fixture = mixFixture(5, 5, filledAlpha(5, 5, 255), bandPx)

      expect(fixture.out.equals(fixture.params.base)).toBe(true)
    }
  })

  it('applies the smoothstep weight and stays symmetric', () => {
    const width = 11
    const height = 11
    const alpha = innerAlpha(width, height, 1)
    const fixture = mixFixture(width, height, alpha, 4)
    const { out } = fixture

    expect(channelAt(out, 1, 5, width, 0)).toBe(SOURCE[0])

    expect(channelAt(out, 2, 5, width, 0)).toBe(
      mixExpectedChannel({ source: SOURCE[0], base: BASE[0], weight: 66 }),
    )

    expect(channelAt(out, 3, 5, width, 0)).toBe(
      mixExpectedChannel({ source: SOURCE[0], base: BASE[0], weight: 189 }),
    )

    expect(channelAt(out, 4, 5, width, 0)).toBe(BASE[0])
    expect(channelAt(out, 9, 5, width, 1)).toBe(channelAt(out, 1, 5, width, 1))
    expect(channelAt(out, 5, 1, width, 2)).toBe(channelAt(out, 5, 9, width, 2))
    expect(channelAt(out, 2, 2, width, 0)).toBe(channelAt(out, 8, 2, width, 0))
    expect(channelAt(out, 2, 2, width, 0)).toBe(channelAt(out, 2, 8, width, 0))
  })

  it('uses euclidean distance around a zero hole', () => {
    const alpha = filledAlpha(5, 5, 255)

    alpha[2 * 5 + 2] = 0

    const fixture = mixFixture(5, 5, alpha, 2)
    const { out, width } = fixture
    const distance = Math.SQRT2
    const t = Math.max(0, Math.min(1, (distance - 1) / (2 - 1)))
    const weight = Math.round(t * t * (3 - 2 * t) * 255)

    expect(weight).toBe(95)

    expect(channelAt(out, 1, 1, width, 0)).toBe(
      mixExpectedChannel({ source: SOURCE[0], base: BASE[0], weight }),
    )

    expect(channelAt(out, 1, 1, width, 0)).toBe(channelAt(out, 3, 1, width, 0))
    expect(channelAt(out, 1, 1, width, 0)).toBe(channelAt(out, 1, 3, width, 0))
    expect(channelAt(out, 1, 1, width, 0)).toBe(channelAt(out, 3, 3, width, 0))
    expect(channelAt(out, 2, 2, width, 0)).toBe(BASE[0])
  })

  it('keeps the alpha channel from the base', () => {
    const alpha = filledAlpha(5, 5, 255)
    const source = solidPixels({ width: 5, height: 5, color: SOURCE })
    const base = solidPixels({ width: 5, height: 5, color: [220, 200, 180, 200] })
    const out = mixMaskBorder({ source, base: base.data, alpha, width: 5, height: 5, bandPx: 3 })

    for (let index = 0; index < 25; index += 1) {
      expect(out[index * 4 + 3]).toBe(200)
    }
  })

  it('changes only pixels in the inward band and alpha support', () => {
    const width = 13
    const height = 13
    const alpha = new Uint8Array(width * height)

    for (let y = 3; y < 10; y += 1) {
      for (let x = 3; x < 10; x += 1) {
        alpha[y * width + x] = 255
      }
    }

    const fixture = mixFixture(width, height, alpha, 3)
    const distances = maskInwardDistances({ alpha, width, height })

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x
        const offset = index * 4
        const isSame = fixture.out[offset] === fixture.params.base[offset]
        const pixelAlpha = alpha[index] ?? 0

        if (pixelAlpha === 0 || (distances[index] ?? 0) >= 3) {
          expect(isSame, `pixel ${String(x)},${String(y)} outside band`).toBe(true)
        } else {
          expect(isSame, `pixel ${String(x)},${String(y)} inside band`).toBe(false)
        }
      }
    }
  })
})
