import { describe, expect, it } from 'vitest'

import { createMaskStrokeSession, strokeMask, strokeSpacing } from '@/core/tools/mask/mask-stroke'
import { createMaskUndoStack } from '@/core/tools/mask/undo-stack'

function maskAt(mask: Uint8Array, width: number, x: number, y: number): number {
  return mask[y * width + x] ?? -1
}

describe('mask stroke', () => {
  it('spaces dabs by a quarter of the radius', () => {
    expect(strokeSpacing(8)).toBe(2)
    expect(strokeSpacing(2)).toBe(1)
    expect(strokeSpacing(400)).toBe(100)
  })

  it('keeps the hard dot and radius semantics', () => {
    const mask = strokeMask({
      mask: new Uint8Array(64 * 64),
      width: 64,
      height: 64,
      points: [{ x: 32, y: 32 }],
      radius: 4,
      hardness: 1,
      isErase: false,
    })

    expect(maskAt(mask, 64, 32, 32)).toBe(255)
    expect(maskAt(mask, 64, 35, 32)).toBe(255)
    expect(maskAt(mask, 64, 36, 32)).toBe(0)
    expect(maskAt(mask, 64, 50, 32)).toBe(0)
  })

  it('carries the remainder between pointer events', () => {
    const mask = new Uint8Array(64 * 64)

    const session = createMaskStrokeSession({
      mask,
      width: 64,
      height: 64,
      radius: 10,
      hardness: 1,
      isErase: false,
    })

    session.dab({ x: 10, y: 10 })

    expect(session.extend({ x: 12, y: 10 })).toBeNull()
    expect(session.extend({ x: 15, y: 10 })).not.toBeNull()
    expect(maskAt(mask, 64, 15, 10)).toBe(255)
  })

  it('interpolates across a fast drag without gaps', () => {
    const mask = new Uint8Array(64 * 64)

    const session = createMaskStrokeSession({
      mask,
      width: 64,
      height: 64,
      radius: 2,
      hardness: 1,
      isErase: false,
    })

    session.dab({ x: 4, y: 32 })
    session.extend({ x: 60, y: 32 })
    session.finish()

    for (let x = 4; x <= 60; x += 1) {
      expect(maskAt(mask, 64, x, 32)).toBe(255)
    }
  })

  it('erases with the same stamp', () => {
    const mask = new Uint8Array(64 * 64).fill(255)

    const session = createMaskStrokeSession({
      mask,
      width: 64,
      height: 64,
      radius: 3,
      hardness: 1,
      isErase: true,
    })

    session.dab({ x: 32, y: 32 })
    session.finish()

    expect(maskAt(mask, 64, 32, 32)).toBe(0)
  })
})

describe('mask stroke delta', () => {
  it('records one region delta that undo restores', () => {
    const mask = new Uint8Array(64 * 64)

    const session = createMaskStrokeSession({
      mask,
      width: 64,
      height: 64,
      radius: 4,
      hardness: 1,
      isErase: false,
    })

    session.dab({ x: 20, y: 20 })
    session.extend({ x: 40, y: 20 })

    const delta = session.finish()
    const stack = createMaskUndoStack()

    expect(delta).not.toBeNull()

    if (delta) {
      stack.push(delta)
    }

    expect(maskAt(mask, 64, 30, 20)).toBe(255)
    expect(stack.undo(mask, 64)).toBe(true)
    expect(maskAt(mask, 64, 30, 20)).toBe(0)
  })
})

describe('mask stroke copy path', () => {
  it('leaves the source buffer untouched', () => {
    const source = new Uint8Array(64 * 64)

    strokeMask({
      mask: source,
      width: 64,
      height: 64,
      points: [{ x: 32, y: 32 }],
      radius: 4,
      hardness: 1,
      isErase: false,
    })

    expect(
      source.every((value) => {
        return value === 0
      }),
    ).toBe(true)
  })
})
