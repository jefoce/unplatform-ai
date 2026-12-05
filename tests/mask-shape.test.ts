import { describe, expect, it } from 'vitest'

import { rasterizeShape, shapeBox } from '@/features/tools/mask/mask-shape'

describe('shapeBox', () => {
  it('uses the drag corners without modifiers', () => {
    expect(
      shapeBox({
        start: { x: 10, y: 20 },
        last: { x: 30, y: 60 },
        isShift: false,
        isAlt: false,
      }),
    ).toEqual({ x: 10, y: 20, width: 20, height: 40 })
  })

  it('forces a square on shift', () => {
    expect(
      shapeBox({
        start: { x: 10, y: 20 },
        last: { x: 30, y: 60 },
        isShift: true,
        isAlt: false,
      }),
    ).toEqual({ x: 10, y: 20, width: 40, height: 40 })
  })

  it('grows from the start point on alt', () => {
    expect(
      shapeBox({
        start: { x: 30, y: 40 },
        last: { x: 10, y: 20 },
        isShift: false,
        isAlt: true,
      }),
    ).toEqual({ x: 20, y: 30, width: 20, height: 20 })
  })
})

describe('rasterizeShape', () => {
  it('fills the rectangle and keeps the old mask values', () => {
    const mask = new Uint8Array(4 * 4)

    mask[15] = 255

    const next = rasterizeShape({
      mask,
      width: 4,
      height: 4,
      kind: 'rectangle',
      box: { x: 0, y: 0, width: 2, height: 2 },
      hardness: 1,
    })

    expect(next[0]).toBe(255)
    expect(next[1]).toBe(255)
    expect(next[2]).toBe(0)
    expect(next[15]).toBe(255)
    expect(next).not.toBe(mask)
  })

  it('fills the circle center and leaves the corner clear', () => {
    const next = rasterizeShape({
      mask: new Uint8Array(8 * 8),
      width: 8,
      height: 8,
      kind: 'circle',
      box: { x: 0, y: 0, width: 8, height: 8 },
      hardness: 1,
    })

    expect(next[4 * 8 + 4]).toBe(255)
    expect(next[0]).toBe(0)
  })
})
