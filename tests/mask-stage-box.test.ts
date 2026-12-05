import { describe, expect, it } from 'vitest'

import {
  fittedBox,
  maskBoxCorners,
  pointerPixel,
  zoomedBox,
} from '@/features/tools/mask/mask-stage-box'

const IMAGE = { width: 1360, height: 768 }
const WIDE = { width: 1600, height: 900 }
const TALL = { width: 900, height: 1200 }
const STAGES = [WIDE, TALL]

const CORNERS = [
  { x: 0, y: 0 },
  { x: IMAGE.width, y: 0 },
  { x: 0, y: IMAGE.height },
  { x: IMAGE.width, y: IMAGE.height },
  { x: IMAGE.width / 2, y: IMAGE.height / 2 },
]

function fitted(stage: { width: number; height: number }) {
  return fittedBox({
    areaWidth: stage.width,
    areaHeight: stage.height,
    imageWidth: IMAGE.width,
    imageHeight: IMAGE.height,
  })
}

describe('mask stage box', () => {
  for (const stage of STAGES) {
    for (const scale of [1, 3]) {
      it(`maps the corners inside ${String(stage.width)}x${String(stage.height)} at zoom ${String(scale)}`, () => {
        const box = fitted(stage)

        expect(box).not.toBeNull()

        if (box === null) {
          return
        }

        const zoomed = zoomedBox(box, scale)

        for (const pixel of CORNERS) {
          const fraction = { x: pixel.x / IMAGE.width, y: pixel.y / IMAGE.height }

          const point = {
            x: zoomed.left + fraction.x * zoomed.width,
            y: zoomed.top + fraction.y * zoomed.height,
          }

          const back = pointerPixel({
            box: zoomed,
            imageWidth: IMAGE.width,
            imageHeight: IMAGE.height,
            clientX: point.x,
            clientY: point.y,
          })

          expect(back).not.toBeNull()

          if (back === null) {
            return
          }

          expect(Math.abs(back.x - pixel.x)).toBeLessThanOrEqual(1)
          expect(Math.abs(back.y - pixel.y)).toBeLessThanOrEqual(1)
        }
      })
    }
  }

  it('keeps the fitted box inside the stage at fit', () => {
    const box = fitted(WIDE)

    expect(box).not.toBeNull()

    if (box === null) {
      return
    }

    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.top).toBeGreaterThanOrEqual(0)
    expect(box.left + box.width).toBeLessThanOrEqual(WIDE.width + 0.001)
    expect(box.top + box.height).toBeLessThanOrEqual(WIDE.height + 0.001)
  })

  it('leaves a 24 px gap on the tight side at fit', () => {
    for (const stage of STAGES) {
      const box = fitted(stage)

      expect(box).not.toBeNull()

      if (box === null) {
        return
      }

      const tightest = Math.min(
        box.left,
        box.top,
        stage.width - (box.left + box.width),
        stage.height - (box.top + box.height),
      )

      expect(tightest).toBeCloseTo(24, 1)
    }
  })

  it('lists the four corners of a box', () => {
    const corners = maskBoxCorners({ left: 10, top: 20, width: 100, height: 50 })

    expect(corners).toHaveLength(4)
    expect(corners[0]).toEqual({ x: 10, y: 20 })
    expect(corners[3]).toEqual({ x: 110, y: 70 })
  })
})
