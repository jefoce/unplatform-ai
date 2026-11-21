import { beforeEach, describe, expect, it } from 'vitest'

import {
  applyMaskStamp,
  clearMaskStampCache,
  getMaskStamp,
  maskStampCacheSize,
} from '@/core/tools/mask/mask-stamp'

describe('mask stamp', () => {
  beforeEach(() => {
    clearMaskStampCache()
  })

  it('reuses the same raster for one radius and hardness pair', () => {
    const first = getMaskStamp({ radius: 8, hardness: 0.85 })
    const second = getMaskStamp({ radius: 8, hardness: 0.85 })

    expect(second).toBe(first)
  })

  it('builds a hard core and a falloff that matches hardness', () => {
    const stamp = getMaskStamp({ radius: 10, hardness: 0.85 })
    const center = 10 * stamp.side + 10

    expect(stamp.alpha[center]).toBe(255)
    expect(stamp.alpha[center + 9]).toBe(170)
    expect(stamp.alpha[center + 10]).toBe(0)
    expect(stamp.alpha[center + 11]).toBe(0)
  })

  it('clamps the radius to the brush bounds', () => {
    expect(getMaskStamp({ radius: 0, hardness: 1 }).radius).toBe(1)
  })

  it('keeps the cache bounded', () => {
    for (let radius = 1; radius <= 30; radius += 1) {
      getMaskStamp({ radius, hardness: 0.5 })
    }

    expect(maskStampCacheSize()).toBeLessThanOrEqual(24)
  })

  it('paints and erases through one blit per dab', () => {
    const stamp = getMaskStamp({ radius: 2, hardness: 1 })
    const mask = new Uint8Array(64)

    applyMaskStamp({ mask, width: 8, height: 8, stamp, x: 4, y: 4, isErase: false })
    expect(mask[4 * 8 + 4]).toBe(255)
    expect(mask[4 * 8 + 5]).toBe(255)
    expect(mask[4 * 8 + 6]).toBe(0)
    expect(mask[4 * 8 + 7]).toBe(0)

    applyMaskStamp({ mask, width: 8, height: 8, stamp, x: 4, y: 4, isErase: true })
    expect(mask[4 * 8 + 4]).toBe(0)
  })

  it('returns the clipped box and null when the dab misses', () => {
    const stamp = getMaskStamp({ radius: 3, hardness: 1 })
    const mask = new Uint8Array(16)

    expect(
      applyMaskStamp({ mask, width: 4, height: 4, stamp, x: 0, y: 0, isErase: false }),
    ).toEqual({ x: 0, y: 0, width: 4, height: 4 })

    expect(applyMaskStamp({ mask, width: 4, height: 4, stamp, x: 20, y: 20, isErase: false })).toBe(
      null,
    )
  })
})
