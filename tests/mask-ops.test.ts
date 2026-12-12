import { describe, expect, it } from 'vitest'

import {
  clearMask,
  featherMask,
  growMask,
  hardnessFalloff,
  invertMask,
  shrinkMask,
} from '@/core/tools/mask/mask-ops'

const SIDE = 64

interface SquareParams {
  mask: Uint8Array
  side: number
  originX: number
  originY: number
  size: number
}

function paintSquare(params: SquareParams): void {
  const { mask, side, originX, originY, size } = params

  for (let y = originY; y < originY + size; y += 1) {
    for (let x = originX; x < originX + size; x += 1) {
      mask[y * side + x] = 255
    }
  }
}

function countOpaque(mask: Uint8Array): number {
  let total = 0

  for (const value of mask) {
    if (value === 255) {
      total += 1
    }
  }

  return total
}

function totalAlpha(mask: Uint8Array): number {
  let total = 0

  for (const value of mask) {
    total += value
  }

  return total
}

describe('mask ops', () => {
  it('inverts a mask twice back to the original', () => {
    const mask = Uint8Array.from({ length: 256 }, (_, index) => {
      return index
    })

    const inverted = invertMask(mask)

    expect(inverted[0]).toBe(255)
    expect(inverted[127]).toBe(128)
    expect(inverted[255]).toBe(0)
    expect(Array.from(invertMask(inverted))).toEqual(Array.from(mask))
    expect(mask[0]).toBe(0)
  })

  it('clears every byte without touching the input', () => {
    const mask = new Uint8Array(SIDE * SIDE).fill(255)
    const cleared = clearMask(mask)

    expect(cleared).toHaveLength(mask.length)
    expect(totalAlpha(cleared)).toBe(0)
    expect(mask[0]).toBe(255)
  })
})

describe('mask morphology', () => {
  it('leaves a zero radius untouched', () => {
    const mask = new Uint8Array(SIDE * SIDE)

    paintSquare({ mask, side: SIDE, originX: 16, originY: 16, size: 32 })

    expect(Array.from(growMask({ mask, width: SIDE, height: SIDE, px: 0 }))).toEqual(
      Array.from(mask),
    )

    expect(Array.from(shrinkMask({ mask, width: SIDE, height: SIDE, px: 0 }))).toEqual(
      Array.from(mask),
    )
  })

  it('rounds the corners when a square grows then shrinks', () => {
    const mask = new Uint8Array(SIDE * SIDE)

    paintSquare({ mask, side: SIDE, originX: 16, originY: 16, size: 32 })

    const grown = growMask({ mask, width: SIDE, height: SIDE, px: 4 })
    const reopened = shrinkMask({ mask: grown, width: SIDE, height: SIDE, px: 4 })

    expect(grown[12 * SIDE + 12]).toBe(0)
    expect(grown[12 * SIDE + 20]).toBe(255)
    expect(reopened[16 * SIDE + 16]).toBe(255)
    expect(countOpaque(reopened)).toBe(32 * 32)
  })

  it('changes the area of a 64 square by the disk radius', () => {
    const canvasSide = 128
    const mask = new Uint8Array(canvasSide * canvasSide)

    paintSquare({ mask, side: canvasSide, originX: 32, originY: 32, size: 64 })

    const grown = growMask({ mask, width: canvasSide, height: canvasSide, px: 8 })
    const shrunk = shrinkMask({ mask, width: canvasSide, height: canvasSide, px: 8 })
    const grownArea = countOpaque(grown)
    const shrunkArea = countOpaque(shrunk)

    expect(shrunkArea).toBe(48 * 48)
    expect(grownArea).toBeGreaterThan(64 * 64)
    expect(grownArea).toBeLessThan((64 + 16) * (64 + 16))
  })
})

describe('mask feather', () => {
  it('returns a copy for a zero radius', () => {
    const mask = Uint8Array.from({ length: 16 }, (_, index) => {
      return index * 10
    })

    const feathered = featherMask({ mask, width: 4, height: 4, px: 0 })

    expect(Array.from(feathered)).toEqual(Array.from(mask))
    expect(feathered).not.toBe(mask)
  })

  it('keeps a solid mask solid and preserves its sum', () => {
    const mask = new Uint8Array(SIDE * SIDE).fill(255)
    const feathered = featherMask({ mask, width: SIDE, height: SIDE, px: 8 })

    expect(totalAlpha(feathered)).toBe(SIDE * SIDE * 255)
    expect(feathered).toEqual(new Uint8Array(SIDE * SIDE).fill(255))
    expect(feathered[0]).toBe(255)
    expect(feathered.at(-1)).toBe(255)
  })

  it('preserves the total alpha of a solid block', () => {
    const mask = new Uint8Array(SIDE * SIDE)

    paintSquare({ mask, side: SIDE, originX: 16, originY: 16, size: 32 })

    const before = totalAlpha(mask)
    const after = totalAlpha(featherMask({ mask, width: SIDE, height: SIDE, px: 4 }))
    const drift = Math.abs(after - before) / before

    expect(drift).toBeLessThan(0.01)
  })

  it('clamps samples at the image border', () => {
    const side = 8
    const mask = new Uint8Array(side * side).fill(255)
    const feathered = featherMask({ mask, width: side, height: side, px: 4 })

    expect(Array.from(feathered)).toEqual(new Array(side * side).fill(255))
  })
})

describe('mask hardness', () => {
  it('widens the falloff as hardness drops', () => {
    const widths = [1, 0.75, 0.5, 0.25, 0].map((hardness) => {
      return hardnessFalloff(hardness)
    })

    expect(widths[0]).toBe(0)
    expect(widths[4]).toBe(1)

    for (let index = 1; index < widths.length; index += 1) {
      expect(widths[index] ?? 0).toBeGreaterThan(widths[index - 1] ?? 0)
    }

    expect(hardnessFalloff(-1)).toBe(1)
    expect(hardnessFalloff(2)).toBe(0)
  })
})
