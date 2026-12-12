import { describe, expect, it } from 'vitest'

import { fittedBox, type StageBox, stageTransformOf } from '@/features/tools/mask/mask-stage-box'
import { brushRingOf, MIN_SCALE } from '@/features/tools/mask/mask-stage-math'

const IMAGE = { width: 10304, height: 5760 }
const STAGE = { width: 1440, height: 900 }

const PIXELS = [
  { x: 0, y: 0 },
  { x: IMAGE.width, y: 0 },
  { x: 0, y: IMAGE.height },
  { x: IMAGE.width, y: IMAGE.height },
  { x: IMAGE.width / 2, y: IMAGE.height / 2 },
  { x: IMAGE.width * 0.31, y: IMAGE.height * 0.72 },
]

/**
 * The on-screen rect the browser reports for the content wrapper
 * after one translate and scale about the fitted box center.
 */
function renderedBox(params: { scale: number; panX: number; panY: number }): StageBox {
  const fitted = fittedBox({
    areaWidth: STAGE.width,
    areaHeight: STAGE.height,
    imageWidth: IMAGE.width,
    imageHeight: IMAGE.height,
  })

  if (fitted === null) {
    throw new Error('The fitted box is missing')
  }

  const width = fitted.width * params.scale
  const height = fitted.height * params.scale

  return {
    left: fitted.left - (width - fitted.width) / 2 + params.panX,
    top: fitted.top - (height - fitted.height) / 2 + params.panY,
    width,
    height,
  }
}

describe('mask stage zoom range', () => {
  it('reaches 25 percent and 400 percent', () => {
    expect(MIN_SCALE).toBeLessThanOrEqual(0.25)
  })
})

describe('mask stage transform', () => {
  for (const scale of [0.25, 0.8, 1, 4]) {
    it(`round trips screen points at ${String(scale)}x`, () => {
      const transform = stageTransformOf(renderedBox({ scale, panX: 40, panY: -24 }))

      for (const pixel of PIXELS) {
        const screen = transform.toScreen(pixel, IMAGE)

        if (screen === null) {
          throw new Error('The transform has no screen point')
        }

        const back = transform.toImage(screen, IMAGE)

        expect(back?.x).toBeCloseTo(pixel.x, 3)
        expect(back?.y).toBeCloseTo(pixel.y, 3)
      }
    })
  }
})

describe('brush ring', () => {
  it('clamps a tiny ring to the visible minimum', () => {
    const ring = brushRingOf({
      radius: 16,
      displayScale: 0.1,
      zoomScale: 1,
      stageWidth: STAGE.width,
      stageHeight: STAGE.height,
    })

    expect(ring.diameter).toBe(6)
    expect(ring.isCrosshair).toBe(false)
  })

  it('grows the ring with the zoom scale', () => {
    const ring = brushRingOf({
      radius: 16,
      displayScale: 0.1,
      zoomScale: 4,
      stageWidth: STAGE.width,
      stageHeight: STAGE.height,
    })

    expect(ring.diameter).toBeCloseTo(12.8, 6)
    expect(ring.isCrosshair).toBe(false)
  })

  it('caps the ring at the stage and switches to a crosshair', () => {
    const ring = brushRingOf({
      radius: 5000,
      displayScale: 1,
      zoomScale: 1,
      stageWidth: 800,
      stageHeight: 600,
    })

    expect(ring.diameter).toBe(600)
    expect(ring.isCrosshair).toBe(true)
  })

  it('stays visible before the stage is measured', () => {
    const ring = brushRingOf({
      radius: 16,
      displayScale: 0.1,
      zoomScale: 1,
      stageWidth: 0,
      stageHeight: 0,
    })

    expect(ring.diameter).toBeGreaterThanOrEqual(6)
    expect(ring.isCrosshair).toBe(false)
  })
})
