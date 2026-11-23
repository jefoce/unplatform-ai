import { describe, expect, it } from 'vitest'

import { contourPath, maskContours, simplifyContour } from '@/features/tools/mask/mask-contour'

function filledBlock(size: number): Uint8Array {
  const mask = new Uint8Array(size * size)

  for (let y = 2; y < size - 2; y += 1) {
    for (let x = 2; x < size - 2; x += 1) {
      mask[y * size + x] = 255
    }
  }

  return mask
}

describe('mask contour', () => {
  it('finds one outer contour for a filled block', () => {
    const contours = maskContours({ mask: filledBlock(16), width: 16, height: 16, epsilon: 1.5 })

    expect(contours.length).toBe(1)
    expect(contours[0]?.length).toBeGreaterThanOrEqual(4)
  })

  it('keeps a straight run when the epsilon allows it', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 5, y: 0.2 },
      { x: 10, y: 0 },
    ]

    expect(simplifyContour(points, 1.5)).toHaveLength(3)
  })

  it('writes one closed SVG path per contour', () => {
    const [contour] = maskContours({ mask: filledBlock(16), width: 16, height: 16, epsilon: 1.5 })

    expect(contour).toBeDefined()

    if (contour === undefined) {
      return
    }

    const path = contourPath(contour)

    expect(path.startsWith('M')).toBe(true)
    expect(path.endsWith('Z')).toBe(true)
  })

  it('finds nothing for an empty mask', () => {
    expect(maskContours({ mask: new Uint8Array(16), width: 4, height: 4, epsilon: 1.5 })).toEqual(
      [],
    )
  })
})
