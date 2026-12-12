import { describe, expect, it } from 'vitest'

import { maskBoundingRect, maskCentroid } from '@/features/tools/mask/mask-area-geometry'
import { rasterizeShape, shapeBox, shapeClickBox } from '@/features/tools/mask/mask-shape'
import { fittedBox, type StageBox, stageTransformOf } from '@/features/tools/mask/mask-stage-box'

const IMAGE = { width: 1600, height: 900 }

const STAGES = [
  { width: 1600, height: 900 },
  { width: 900, height: 1200 },
]

function clientAt(box: StageBox, pixel: { x: number; y: number }): { x: number; y: number } {
  return {
    x: box.left + (pixel.x / IMAGE.width) * box.width,
    y: box.top + (pixel.y / IMAGE.height) * box.height,
  }
}

function scaledBox(box: StageBox, scale: number): StageBox {
  const width = box.width * scale
  const height = box.height * scale

  return {
    left: box.left - (width - box.width) / 2,
    top: box.top - (height - box.height) / 2,
    width,
    height,
  }
}

function mapToImage(box: StageBox, client: { x: number; y: number }) {
  return stageTransformOf(box).toImage(client, IMAGE)
}

describe('shape mask mapping', () => {
  for (const stage of STAGES) {
    for (const scale of [1, 3]) {
      it(`centres a circle on the image centre in ${String(stage.width)}x${String(stage.height)} at zoom ${String(scale)}`, () => {
        const fitted = fittedBox({
          areaWidth: stage.width,
          areaHeight: stage.height,
          imageWidth: IMAGE.width,
          imageHeight: IMAGE.height,
        })

        expect(fitted).not.toBeNull()

        if (fitted === null) {
          return
        }

        const box = scaledBox(fitted, scale)
        const centre = { x: IMAGE.width / 2, y: IMAGE.height / 2 }
        const radius = Math.min(IMAGE.width, IMAGE.height) * 0.1
        const start = mapToImage(box, clientAt(box, { x: centre.x - radius, y: centre.y - radius }))
        const last = mapToImage(box, clientAt(box, { x: centre.x + radius, y: centre.y + radius }))

        expect(start).not.toBeNull()
        expect(last).not.toBeNull()

        if (start === null || last === null) {
          return
        }

        const shape = shapeBox({ start, last, isShift: true, isAlt: false })

        const next = rasterizeShape({
          mask: new Uint8Array(IMAGE.width * IMAGE.height),
          width: IMAGE.width,
          height: IMAGE.height,
          kind: 'circle',
          box: shape,
          hardness: 1,
        })

        const centroid = maskCentroid({
          mask: next,
          width: IMAGE.width,
          height: IMAGE.height,
        })

        expect(centroid).not.toBeNull()

        if (centroid === null) {
          return
        }

        expect(Math.abs(centroid.x - centre.x) / IMAGE.width).toBeLessThan(0.01)
        expect(Math.abs(centroid.y - centre.y) / IMAGE.height).toBeLessThan(0.01)

        const bounds = maskBoundingRect({
          mask: next,
          width: IMAGE.width,
          height: IMAGE.height,
        })

        expect(bounds).not.toBeNull()

        if (bounds === null) {
          return
        }

        expect(Math.abs(bounds.x * IMAGE.width - shape.x)).toBeLessThanOrEqual(2)
        expect(Math.abs(bounds.w * IMAGE.width - shape.width)).toBeLessThanOrEqual(2)
      })
    }
  }
})

describe('shapeClickBox', () => {
  it('draws a circle of the brush footprint on a click', () => {
    const radius = 16
    const box = shapeClickBox({ point: { x: 800, y: 450 }, radius })

    const next = rasterizeShape({
      mask: new Uint8Array(IMAGE.width * IMAGE.height),
      width: IMAGE.width,
      height: IMAGE.height,
      kind: 'circle',
      box,
      hardness: 1,
    })

    const centroid = maskCentroid({ mask: next, width: IMAGE.width, height: IMAGE.height })
    const bounds = maskBoundingRect({ mask: next, width: IMAGE.width, height: IMAGE.height })

    expect(box).toEqual({ x: 784, y: 434, width: 32, height: 32 })
    expect(Math.abs((centroid?.x ?? 0) - 800)).toBeLessThanOrEqual(1)
    expect(Math.abs((centroid?.y ?? 0) - 450)).toBeLessThanOrEqual(1)
    expect(bounds?.w).toBeCloseTo(32 / IMAGE.width, 2)
    expect(bounds?.h).toBeCloseTo(32 / IMAGE.height, 2)
  })
})
