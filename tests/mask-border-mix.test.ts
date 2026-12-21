import { describe, expect, it } from 'vitest'

import { maskBorderBandPx, mixMaskBorder } from '@/server/tools/mask/border-mix'
import type { RgbaPixels } from '@/server/tools/mask/pixels'

type Rgb = [number, number, number]

function solidImage(width: number, height: number, rgb: Rgb, alpha = 255): RgbaPixels {
  const data = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4

    data[offset] = rgb[0]
    data[offset + 1] = rgb[1]
    data[offset + 2] = rgb[2]
    data[offset + 3] = alpha
  }

  return { data, width, height }
}

function mixChannel(source: number, base: number, weight: number): number {
  return Math.round((source * (255 - weight) + base * weight) / 255)
}

function smoothstepWeight(distance: number, bandPx: number): number {
  const t = Math.max(0, Math.min(1, (distance - 1) / (bandPx - 1)))

  return Math.round(t * t * (3 - 2 * t) * 255)
}

function rgbAt(data: Buffer, width: number, x: number, y: number): Rgb {
  const offset = (y * width + x) * 4

  return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0]
}

function alphaAt(data: Buffer, width: number, x: number, y: number): number {
  return data[(y * width + x) * 4 + 3] ?? 0
}

function inwardDistances(alpha: Uint8Array, width: number, height: number): Float64Array {
  const zeros: number[] = []

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((alpha[y * width + x] ?? 0) === 0) {
        zeros.push(x, y)
      }
    }
  }

  const out = new Float64Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if ((alpha[index] ?? 0) === 0) {
        continue
      }

      const left = x + 1
      const right = width - x
      const top = y + 1
      const bottom = height - y
      let best = Math.min(left * left, right * right, top * top, bottom * bottom)

      for (let zero = 0; zero < zeros.length; zero += 2) {
        const dx = x - (zeros[zero] ?? 0)
        const dy = y - (zeros[zero + 1] ?? 0)
        const distance = dx * dx + dy * dy

        if (distance < best) {
          best = distance
        }
      }

      out[index] = Math.sqrt(best)
    }
  }

  return out
}

describe('mask border band width', () => {
  it('follows the short side ratio, minimum and margin cap', () => {
    expect(maskBorderBandPx({ shortSide: 100, marginPx: 100 })).toBe(16)
    expect(maskBorderBandPx({ shortSide: 500, marginPx: 100 })).toBe(16)
    expect(maskBorderBandPx({ shortSide: 1000, marginPx: 100 })).toBe(30)
    expect(maskBorderBandPx({ shortSide: 500, marginPx: 8 })).toBe(8)
    expect(maskBorderBandPx({ shortSide: 500, marginPx: 1 })).toBe(1)
  })

  it('returns zero for zero or negative sides and margins', () => {
    expect(maskBorderBandPx({ shortSide: 0, marginPx: 8 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: -5, marginPx: 8 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: 100, marginPx: 0 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: 100, marginPx: -2 })).toBe(0)
  })

  it('returns zero for non-finite inputs', () => {
    expect(maskBorderBandPx({ shortSide: Number.NaN, marginPx: 8 })).toBe(0)
    expect(maskBorderBandPx({ shortSide: 100, marginPx: Number.NaN })).toBe(0)
    expect(maskBorderBandPx({ shortSide: 100, marginPx: Number.POSITIVE_INFINITY })).toBe(0)
    expect(maskBorderBandPx({ shortSide: Number.POSITIVE_INFINITY, marginPx: 8 })).toBe(0)
  })
})

describe('mask border mix', () => {
  const SOURCE: Rgb = [20, 40, 60]
  const BASE: Rgb = [220, 200, 180]

  it('leaves the base unchanged when bandPx is at most one', () => {
    const source = solidImage(5, 5, SOURCE)
    const base = solidImage(5, 5, BASE)
    const alpha = new Uint8Array(25).fill(255)

    for (const bandPx of [0, 1, -3]) {
      const out = mixMaskBorder({
        source,
        base: base.data,
        alpha,
        width: 5,
        height: 5,
        bandPx,
      })

      expect(out.equals(base.data)).toBe(true)
    }
  })

  it('leaves the base unchanged for an empty mask', () => {
    const source = solidImage(5, 5, SOURCE)
    const base = solidImage(5, 5, BASE)
    const alpha = new Uint8Array(25)
    const out = mixMaskBorder({
      source,
      base: base.data,
      alpha,
      width: 5,
      height: 5,
      bandPx: 3,
    })

    expect(out.equals(base.data)).toBe(true)
  })

  it('treats pixels outside the image as zero alpha for 1x and 2x images', () => {
    for (const [width, height] of [
      [1, 1],
      [2, 2],
      [1, 5],
      [5, 1],
    ] as const) {
      const source = solidImage(width, height, SOURCE)
      const base = solidImage(width, height, BASE)
      const alpha = new Uint8Array(width * height).fill(255)
      const out = mixMaskBorder({
        source,
        base: base.data,
        alpha,
        width,
        height,
        bandPx: 3,
      })

      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          expect(rgbAt(out, width, x, y)).toEqual(SOURCE)
          expect(alphaAt(out, width, x, y)).toBe(255)
        }
      }
    }
  })

  it('handles a tiny one-pixel mask without reading out of bounds', () => {
    const width = 5
    const height = 5
    const source = solidImage(width, height, SOURCE)
    const base = solidImage(width, height, BASE)
    const alpha = new Uint8Array(width * height)

    alpha[2 * width + 2] = 255

    const out = mixMaskBorder({
      source,
      base: base.data,
      alpha,
      width,
      height,
      bandPx: 3,
    })

    expect(rgbAt(out, width, 2, 2)).toEqual(SOURCE)
    expect(rgbAt(out, width, 1, 2)).toEqual(BASE)
    expect(rgbAt(out, width, 2, 1)).toEqual(BASE)
    expect(rgbAt(out, width, 0, 0)).toEqual(BASE)
  })

  it('applies the exact smoothstep weight, keeps the interior and stays symmetric', () => {
    const width = 9
    const height = 9
    const bandPx = 4
    const source = solidImage(width, height, SOURCE)
    const base = solidImage(width, height, BASE)
    const alpha = new Uint8Array(width * height).fill(255)
    const out = mixMaskBorder({
      source,
      base: base.data,
      alpha,
      width,
      height,
      bandPx,
    })

    expect(rgbAt(out, width, 0, 4)).toEqual(SOURCE)

    const weightTwo = smoothstepWeight(2, bandPx)
    const expectedTwo: Rgb = [
      mixChannel(SOURCE[0], BASE[0], weightTwo),
      mixChannel(SOURCE[1], BASE[1], weightTwo),
      mixChannel(SOURCE[2], BASE[2], weightTwo),
    ]

    expect(rgbAt(out, width, 1, 4)).toEqual(expectedTwo)

    const weightThree = smoothstepWeight(3, bandPx)
    const expectedThree: Rgb = [
      mixChannel(SOURCE[0], BASE[0], weightThree),
      mixChannel(SOURCE[1], BASE[1], weightThree),
      mixChannel(SOURCE[2], BASE[2], weightThree),
    ]

    expect(rgbAt(out, width, 2, 4)).toEqual(expectedThree)
    expect(rgbAt(out, width, 3, 4)).toEqual(BASE)
    expect(rgbAt(out, width, 4, 4)).toEqual(BASE)

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        expect(rgbAt(out, width, x, y)).toEqual(rgbAt(out, width, width - 1 - x, y))
        expect(rgbAt(out, width, x, y)).toEqual(rgbAt(out, width, x, height - 1 - y))
        expect(alphaAt(out, width, x, y)).toBe(255)
      }
    }
  })

  it('mixes diagonal neighbours by Euclidean distance and is symmetric around a hole', () => {
    const width = 5
    const height = 5
    const bandPx = 2
    const source = solidImage(width, height, SOURCE)
    const base = solidImage(width, height, BASE)
    const alpha = new Uint8Array(width * height).fill(255)

    alpha[2 * width + 2] = 0

    const out = mixMaskBorder({
      source,
      base: base.data,
      alpha,
      width,
      height,
      bandPx,
    })
    const weight = smoothstepWeight(Math.SQRT2, bandPx)
    const expected: Rgb = [
      mixChannel(SOURCE[0], BASE[0], weight),
      mixChannel(SOURCE[1], BASE[1], weight),
      mixChannel(SOURCE[2], BASE[2], weight),
    ]

    expect(rgbAt(out, width, 1, 1)).toEqual(expected)
    expect(rgbAt(out, width, 3, 1)).toEqual(expected)
    expect(rgbAt(out, width, 1, 3)).toEqual(expected)
    expect(rgbAt(out, width, 3, 3)).toEqual(expected)
    expect(rgbAt(out, width, 2, 2)).toEqual(BASE)
    expect(alphaAt(out, width, 2, 2)).toBe(255)
  })

  it('keeps the alpha channel from the base', () => {
    const width = 5
    const height = 5
    const source = solidImage(width, height, SOURCE, 255)
    const base = solidImage(width, height, BASE, 200)
    const alpha = new Uint8Array(width * height).fill(255)
    const out = mixMaskBorder({
      source,
      base: base.data,
      alpha,
      width,
      height,
      bandPx: 3,
    })

    expect(rgbAt(out, width, 0, 2)).toEqual(SOURCE)
    expect(alphaAt(out, width, 0, 2)).toBe(200)
    expect(alphaAt(out, width, 2, 2)).toBe(200)
  })

  it('handles non-finite dimensions and short buffers without throwing', () => {
    const source = solidImage(3, 3, SOURCE)
    const base = solidImage(3, 3, BASE)
    const alpha = new Uint8Array(9).fill(255)

    for (const params of [
      { width: Number.NaN, height: 3, bandPx: 2 },
      { width: 3, height: Number.NaN, bandPx: 2 },
      { width: 0, height: 3, bandPx: 2 },
      { width: 3, height: 3, bandPx: Number.NaN },
      { width: 3, height: 3, bandPx: Number.POSITIVE_INFINITY },
    ]) {
      const out = mixMaskBorder({
        source,
        base: base.data,
        alpha,
        ...params,
      })

      expect(out.equals(base.data)).toBe(true)
    }

    const shortBase = Buffer.alloc(4)
    const out = mixMaskBorder({
      source,
      base: shortBase,
      alpha,
      width: 3,
      height: 3,
      bandPx: 2,
    })

    expect(out.equals(shortBase)).toBe(true)
  })

  it('only changes pixels inside the alpha support and its inward band', () => {
    const width = 11
    const height = 11
    const bandPx = 3
    const source = solidImage(width, height, SOURCE)
    const base = solidImage(width, height, BASE)
    const alpha = new Uint8Array(width * height)

    for (let y = 3; y < 8; y += 1) {
      for (let x = 3; x < 8; x += 1) {
        alpha[y * width + x] = 255
      }
    }

    const finalDistances = inwardDistances(alpha, width, height)
    const out = mixMaskBorder({
      source,
      base: base.data,
      alpha,
      width,
      height,
      bandPx,
    })

    for (let index = 0; index < width * height; index += 1) {
      const x = index % width
      const y = Math.floor(index / width)
      const changed = rgbAt(out, width, x, y).some((value, channel) => {
        return value !== BASE[channel]
      })

      if ((alpha[index] ?? 0) === 0 || (finalDistances[index] ?? 0) >= bandPx) {
        expect(changed, `pixel ${String(x)},${String(y)} outside band`).toBe(false)
      } else {
        expect(changed, `pixel ${String(x)},${String(y)} inside band`).toBe(true)
      }
    }
  })
})
