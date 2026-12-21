import { describe, expect, it } from 'vitest'

import { mixMaskBorder } from '@/server/tools/mask/border-mix'

import { channelAt, type RgbaColor, solidPixels } from './helpers/mask-border-fixture'

const SOURCE: RgbaColor = [20, 40, 60, 255]
const BASE: RgbaColor = [220, 200, 180, 255]

function alphaOf(width: number, height: number, value: number): Uint8Array {
  return new Uint8Array(width * height).fill(value)
}

function runMix(width: number, height: number, alpha: Uint8Array, bandPx: number): Buffer {
  const source = solidPixels({ width, height, color: SOURCE })
  const base = solidPixels({ width, height, color: BASE })

  return mixMaskBorder({ source, base: base.data, alpha, width, height, bandPx })
}

function expectSourcePixel(out: Buffer, width: number, x: number, y: number): void {
  expect(channelAt(out, x, y, width, 0)).toBe(SOURCE[0])
  expect(channelAt(out, x, y, width, 3)).toBe(SOURCE[3])
}

function expectBasePixel(out: Buffer, width: number, x: number, y: number): void {
  expect(channelAt(out, x, y, width, 0)).toBe(BASE[0])
  expect(channelAt(out, x, y, width, 3)).toBe(BASE[3])
}

describe('mask border mix edge cases', () => {
  it('returns the base bytes for an empty mask', () => {
    const out = runMix(6, 5, alphaOf(6, 5, 0), 4)
    const base = solidPixels({ width: 6, height: 5, color: BASE })

    expect(out.equals(base.data)).toBe(true)
  })

  it('counts image borders as zero alpha on tiny images', () => {
    expectSourcePixel(runMix(1, 1, alphaOf(1, 1, 255), 3), 1, 0, 0)

    const twoByTwo = runMix(2, 2, alphaOf(2, 2, 255), 3)

    for (let y = 0; y < 2; y += 1) {
      for (let x = 0; x < 2; x += 1) {
        expectSourcePixel(twoByTwo, 2, x, y)
      }
    }

    const row = runMix(5, 1, alphaOf(5, 1, 255), 2)

    for (let x = 0; x < 5; x += 1) {
      expectSourcePixel(row, 5, x, 0)
    }

    const column = runMix(1, 5, alphaOf(1, 5, 255), 2)

    for (let y = 0; y < 5; y += 1) {
      expectSourcePixel(column, 1, 0, y)
    }
  })

  it('handles a tiny single-pixel mask with no out of bounds', () => {
    const alpha = alphaOf(5, 5, 0)

    alpha[2 * 5 + 2] = 255

    const out = runMix(5, 5, alpha, 3)

    expectSourcePixel(out, 5, 2, 2)
    expectBasePixel(out, 5, 0, 0)
    expectBasePixel(out, 5, 2, 1)
  })

  it('keeps the base for margin one and disabled bands', () => {
    const alpha = alphaOf(5, 5, 255)

    expect(
      runMix(5, 5, alpha, 1).equals(solidPixels({ width: 5, height: 5, color: BASE }).data),
    ).toBe(true)
  })

  it('returns the base safely for malformed or non-finite inputs', () => {
    const source = solidPixels({ width: 5, height: 5, color: SOURCE })
    const base = solidPixels({ width: 5, height: 5, color: BASE })
    const alpha = alphaOf(5, 5, 255)

    const cases = [
      { width: Number.NaN, height: 5, bandPx: 3, alpha, base: base.data },
      { width: 5, height: Number.POSITIVE_INFINITY, bandPx: 3, alpha, base: base.data },
      { width: 0, height: 5, bandPx: 3, alpha, base: base.data },
      { width: 5, height: 5, bandPx: Number.NaN, alpha, base: base.data },
      { width: 5, height: 5, bandPx: 3, alpha: new Uint8Array(4), base: base.data },
      { width: 5, height: 5, bandPx: 3, alpha, base: Buffer.alloc(4) },
    ]

    for (const item of cases) {
      const out = mixMaskBorder({ source, ...item })

      expect(out.equals(item.base)).toBe(true)
    }

    const shortSource = solidPixels({ width: 2, height: 2, color: SOURCE })

    const out = mixMaskBorder({
      source: shortSource,
      base: base.data,
      alpha,
      width: 5,
      height: 5,
      bandPx: 3,
    })

    expect(out.equals(base.data)).toBe(true)
  })
})
