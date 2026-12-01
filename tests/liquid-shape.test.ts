import { describe, expect, it } from 'vitest'

import { shapePaths } from '@/features/image-generator/liquid-shape'

describe('liquid shape corners', () => {
  it('gives all four outer corners the same radius', () => {
    const paths = shapePaths({
      width: 600,
      panelHeight: 120,
      buttonLeft: 480,
      buttonBottom: 160,
      radius: 16,
      fillet: 20,
    })

    const corners = Object.values(paths.radii)

    expect(new Set(corners).size).toBe(1)
    expect(corners[0]).toBe(16)
  })

  it('keeps the corner radius inside the button height', () => {
    const paths = shapePaths({
      width: 600,
      panelHeight: 120,
      buttonLeft: 480,
      buttonBottom: 160,
      radius: 40,
      fillet: 20,
    })

    expect(Object.values(paths.radii)).toEqual([24, 24, 24, 24])
  })
})
