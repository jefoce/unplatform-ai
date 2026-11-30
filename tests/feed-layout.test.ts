import { describe, expect, it } from 'vitest'

import {
  gridLayout,
  listRowHeight,
  masonryRows,
  skeletonAspect,
} from '@/features/history/list/feed-layout'

import { ZOOM_MAX, ZOOM_MIN } from '../src/core/constants'

describe('listRowHeight', () => {
  it('keeps the row minimum on a narrow feed', () => {
    expect(listRowHeight({ width: 600, zoom: ZOOM_MAX })).toBe(304)
  })

  it('grows with zoom at a fixed width', () => {
    const heights = [ZOOM_MIN, 1, 2, 3, 4, ZOOM_MAX].map((zoom) => {
      return listRowHeight({ width: 1600, zoom })
    })

    expect(heights).toEqual(
      [...heights].sort((left, right) => {
        return left - right
      }),
    )
  })
})

describe('gridLayout', () => {
  it('divides the width minus gaps by the zoom column count', () => {
    expect(gridLayout({ width: 1000, zoom: ZOOM_MAX }).columns).toBe(3)
    expect(gridLayout({ width: 1000, zoom: ZOOM_MAX }).tileWidth).toBeCloseTo(325.333, 3)
  })
})

describe('masonryRows', () => {
  it('uses a square placeholder for images and 16:9 for videos', () => {
    expect(skeletonAspect('image')).toBe(1)
    expect(skeletonAspect('video')).toBeCloseTo(16 / 9, 6)
  })

  it('justifies two uniform tiles into one row', () => {
    const rows = masonryRows({
      items: [
        { id: 'a', aspect: 1 },
        { id: 'b', aspect: 1 },
      ],
      width: 1000,
      zoom: ZOOM_MAX,
    })

    expect(rows).toHaveLength(1)
    expect(rows[0]?.items).toHaveLength(2)
  })
})
