import { describe, expect, it } from 'vitest'

import { maskBounds } from '@/core/tools/mask/masks'

const SIDE = 10

describe('mask bounds', () => {
  it('covers the whole frame for an empty mask', () => {
    expect(maskBounds({ mask: new Uint8Array(SIDE * SIDE), width: SIDE, height: SIDE })).toEqual({
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    })
  })

  it('wraps a single painted pixel', () => {
    const mask = new Uint8Array(SIDE * SIDE)

    mask[3 * SIDE + 2] = 255

    expect(maskBounds({ mask, width: SIDE, height: SIDE })).toEqual({
      x: 2 / SIDE,
      y: 3 / SIDE,
      w: 1 / SIDE,
      h: 1 / SIDE,
    })
  })

  it('covers the whole frame for a full mask', () => {
    const mask = new Uint8Array(SIDE * SIDE).fill(255)

    expect(maskBounds({ mask, width: SIDE, height: SIDE })).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })

  it('returns null for a null mask', () => {
    expect(maskBounds({ mask: null, width: SIDE, height: SIDE })).toBeNull()
  })
})
