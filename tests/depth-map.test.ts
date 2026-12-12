import { describe, expect, it } from 'vitest'

import { depthBytesOf, depthRangeOf } from '@/server/tools/depth/map'

describe('depth map range', () => {
  it('normalises across every frame of one clip', () => {
    const range = depthRangeOf([Float32Array.from([0, 0.5]), Float32Array.from([1, 2])])

    expect(range).toEqual({ min: 0, max: 2 })
  })

  it('ignores non-finite samples', () => {
    const range = depthRangeOf([Float32Array.from([Number.NaN, 1, Number.POSITIVE_INFINITY])])

    expect(range).toEqual({ min: 1, max: 1 })
  })
})

describe('depth bytes', () => {
  const data = Float32Array.from([0, 0.5, 1])
  const range = { min: 0, max: 1 }

  it('keeps near bright for inverse depth', () => {
    const bytes = depthBytesOf({ data, depthMode: 'inverse', range, isNearDark: false })

    expect(Array.from(bytes)).toEqual([0, 128, 255])
  })

  it('flips metric depth so near stays bright', () => {
    const bytes = depthBytesOf({ data, depthMode: 'metric', range, isNearDark: false })

    expect(Array.from(bytes)).toEqual([255, 128, 0])
  })

  it('normalizes every frame against one clip range', () => {
    const first = Float32Array.from([0, 100])
    const second = Float32Array.from([50, 60])
    const range = depthRangeOf([first, second])

    expect(range).toEqual({ min: 0, max: 100 })

    expect(
      Array.from(depthBytesOf({ data: second, depthMode: 'inverse', range, isNearDark: false })),
    ).toEqual([128, 153])
  })

  it('inverts near to dark when asked', () => {
    const bytes = depthBytesOf({ data, depthMode: 'inverse', range, isNearDark: true })

    expect(Array.from(bytes)).toEqual([255, 128, 0])
  })

  it('uses the clip range instead of the frame range', () => {
    const frame = Float32Array.from([1, 2])

    const bytes = depthBytesOf({
      data: frame,
      depthMode: 'inverse',
      range: { min: 0, max: 4 },
      isNearDark: false,
    })

    expect(Array.from(bytes)).toEqual([64, 128])
  })
})
