import { describe, expect, it } from 'vitest'

import { type MaskPoint, strokeMask } from '@/core/tools/mask/mask-stroke'

const SIDE = 64

function partialCount(mask: Uint8Array): number {
  let total = 0

  for (const value of mask) {
    if (value > 0 && value < 255) {
      total += 1
    }
  }

  return total
}

function sample(mask: Uint8Array, x: number, y: number): number {
  return mask[y * SIDE + x] ?? 0
}

function paintStroke(params: {
  mask: Uint8Array
  points: MaskPoint[]
  radius: number
  hardness: number
  isErase: boolean
}): Uint8Array {
  const { mask, points, radius, hardness, isErase } = params

  return strokeMask({ mask, width: SIDE, height: SIDE, points, radius, hardness, isErase })
}

describe('mask stroke', () => {
  it('paints a hard dot inside its radius only', () => {
    const mask = new Uint8Array(SIDE * SIDE)

    const painted = paintStroke({
      mask,
      points: [{ x: 32, y: 32 }],
      radius: 4,
      hardness: 1,
      isErase: false,
    })

    expect(sample(painted, 32, 32)).toBe(255)
    expect(sample(painted, 35, 32)).toBe(255)
    expect(sample(painted, 36, 32)).toBe(0)
    expect(sample(painted, 0, 0)).toBe(0)
    expect(mask[32 * SIDE + 32]).toBe(0)
  })

  it('leaves no gaps on a fast drag', () => {
    const mask = new Uint8Array(SIDE * SIDE)

    const painted = paintStroke({
      mask,
      points: [
        { x: 2, y: 32 },
        { x: 61, y: 32 },
      ],
      radius: 2,
      hardness: 1,
      isErase: false,
    })

    for (let x = 2; x <= 61; x += 1) {
      expect(sample(painted, x, 32)).toBe(255)
    }
  })

  it('erases along the path without touching the rest', () => {
    const mask = new Uint8Array(SIDE * SIDE).fill(255)

    const erased = paintStroke({
      mask,
      points: [
        { x: 10, y: 32 },
        { x: 50, y: 32 },
      ],
      radius: 3,
      hardness: 1,
      isErase: true,
    })

    expect(sample(erased, 30, 32)).toBe(0)
    expect(sample(erased, 10, 32)).toBe(0)
    expect(sample(erased, 0, 0)).toBe(255)
    expect(sample(erased, 63, 63)).toBe(255)
  })
})

describe('mask stroke falloff', () => {
  it('widens the soft edge as hardness drops', () => {
    const mask = new Uint8Array(SIDE * SIDE)

    const hard = paintStroke({
      mask,
      points: [{ x: 32, y: 32 }],
      radius: 10,
      hardness: 1,
      isErase: false,
    })

    const soft = paintStroke({
      mask,
      points: [{ x: 32, y: 32 }],
      radius: 10,
      hardness: 0,
      isErase: false,
    })

    expect(partialCount(hard)).toBe(0)
    expect(partialCount(soft)).toBeGreaterThan(0)
    expect(sample(soft, 32, 32)).toBe(255)
  })

  it('returns a copy when the path is empty', () => {
    const mask = new Uint8Array(SIDE * SIDE).fill(7)

    const painted = paintStroke({
      mask,
      points: [],
      radius: 4,
      hardness: 1,
      isErase: false,
    })

    expect(Array.from(painted)).toEqual(Array.from(mask))
    expect(painted).not.toBe(mask)
  })
})
