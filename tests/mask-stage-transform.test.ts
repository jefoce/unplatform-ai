import { describe, expect, it } from 'vitest'

import {
  fittedBox,
  type ImagePoint,
  type StageBox,
  stageTransformOf,
} from '@/features/tools/mask/mask-stage-box'

const IMAGE = { width: 10304, height: 5760 }
const WIDE_STAGE = { width: 1440, height: 900 }
const STAGES = [WIDE_STAGE, { width: 2560, height: 1400 }]
const SCALES = [0.8, 1, 2.01]

const PIXELS: ImagePoint[] = [
  { x: 0, y: 0 },
  { x: IMAGE.width, y: 0 },
  { x: 0, y: IMAGE.height },
  { x: IMAGE.width, y: IMAGE.height },
  { x: IMAGE.width * 0.37, y: IMAGE.height * 0.61 },
]

interface RenderedBoxParams {
  stage: { width: number; height: number }
  scale: number
  pan: { x: number; y: number }
}

/**
 * Rendered image box: the fitted box scaled about the stage centre, then panned.
 */
function renderedBox(params: RenderedBoxParams): StageBox {
  const { stage, scale, pan } = params

  const fitted = fittedBox({
    areaWidth: stage.width,
    areaHeight: stage.height,
    imageWidth: IMAGE.width,
    imageHeight: IMAGE.height,
  })

  if (fitted === null) {
    throw new Error('The stage has no fitted box')
  }

  const width = fitted.width * scale
  const height = fitted.height * scale

  const zoomed = {
    left: fitted.left - (width - fitted.width) / 2,
    top: fitted.top - (height - fitted.height) / 2,
    width,
    height,
  }

  return { ...zoomed, left: zoomed.left + pan.x, top: zoomed.top + pan.y }
}

describe('stage transform', () => {
  for (const stage of STAGES) {
    for (const scale of SCALES) {
      it(`round trips screen to image at zoom ${String(scale)} in ${String(stage.width)}`, () => {
        const transform = stageTransformOf(renderedBox({ stage, scale, pan: { x: 0, y: 0 } }))

        for (const pixel of PIXELS) {
          const screen = transform.toScreen(pixel, IMAGE)

          expect(screen).not.toBeNull()

          if (screen === null) {
            continue
          }

          const back = transform.toImage(screen, IMAGE)

          expect(back).not.toBeNull()

          if (back === null) {
            continue
          }

          expect(back.x).toBeCloseTo(pixel.x, 6)
          expect(back.y).toBeCloseTo(pixel.y, 6)
        }
      })
    }
  }

  it('includes the pan in the mapping', () => {
    const pixel = { x: IMAGE.width * 0.25, y: IMAGE.height * 0.75 }

    const panned = stageTransformOf(
      renderedBox({ stage: WIDE_STAGE, scale: 2.01, pan: { x: 137, y: -84 } }),
    )

    const fitted = stageTransformOf(
      renderedBox({ stage: WIDE_STAGE, scale: 2.01, pan: { x: 0, y: 0 } }),
    )

    const moved = panned.toScreen(pixel, IMAGE)
    const base = fitted.toScreen(pixel, IMAGE)

    expect(moved).not.toBeNull()
    expect(base).not.toBeNull()

    if (moved === null || base === null) {
      return
    }

    expect(moved.x - base.x).toBeCloseTo(137, 6)
    expect(moved.y - base.y).toBeCloseTo(-84, 6)
  })

  it('maps a screen fraction to the same image fraction at 0.8', () => {
    const rect = renderedBox({ stage: WIDE_STAGE, scale: 0.8, pan: { x: 0, y: 0 } })
    const transform = stageTransformOf(rect)

    const image = transform.toImage(
      { x: rect.left + rect.width * 0.3, y: rect.top + rect.height * 0.4 },
      IMAGE,
    )

    expect(image?.x).toBeCloseTo(IMAGE.width * 0.3, 6)
    expect(image?.y).toBeCloseTo(IMAGE.height * 0.4, 6)
  })
})
