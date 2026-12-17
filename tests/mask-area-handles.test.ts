import { describe, expect, it } from 'vitest'

import { handleAnchorOf, MASK_AREA_HANDLES } from '@/features/tools/mask/mask-area-geometry'

describe('mask area handle anchors', () => {
  it('centres the four corners and four edge midpoints', () => {
    expect(handleAnchorOf('nw')).toEqual({ x: 0, y: 0 })
    expect(handleAnchorOf('n')).toEqual({ x: 0.5, y: 0 })
    expect(handleAnchorOf('ne')).toEqual({ x: 1, y: 0 })
    expect(handleAnchorOf('e')).toEqual({ x: 1, y: 0.5 })
    expect(handleAnchorOf('se')).toEqual({ x: 1, y: 1 })
    expect(handleAnchorOf('s')).toEqual({ x: 0.5, y: 1 })
    expect(handleAnchorOf('sw')).toEqual({ x: 0, y: 1 })
    expect(handleAnchorOf('w')).toEqual({ x: 0, y: 0.5 })
  })

  it('lists every handle once', () => {
    expect([...MASK_AREA_HANDLES].sort()).toEqual(['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w'])
  })
})
