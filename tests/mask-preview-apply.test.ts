import { describe, expect, it } from 'vitest'

import { type MaskPoint, strokeMask } from '@/core/tools/mask/mask-stroke'
import { createLiveStroke } from '@/features/tools/mask/mask-display-stroke'
import type { Renderer } from '@/features/tools/mask/mask-renderer'

interface PaintedRect {
  x: number
  y: number
  width: number
  height: number
}

interface FakeRenderer {
  renderer: Renderer
  painted: PaintedRect[]
  restored: PaintedRect[]
}

function fakeRenderer(): FakeRenderer {
  const painted: PaintedRect[] = []
  const restored: PaintedRect[] = []

  const renderer = {
    paintMaskRegion: ({ rect }: { mask: Uint8Array; rect: PaintedRect }) => {
      painted.push(rect)
    },
    paintRegion: ({ rect }: { rect: PaintedRect }) => {
      restored.push(rect)
    },
  } as unknown as Renderer

  return { renderer, painted, restored }
}

const SIZE = 96

function baseMask(): Uint8Array {
  const mask = new Uint8Array(SIZE * SIZE)

  for (let y = 32; y < 64; y += 1) {
    for (let x = 32; x < 64; x += 1) {
      mask[y * SIZE + x] = 255
    }
  }

  return mask
}

function pointsOf(): MaskPoint[] {
  return [
    { x: 20, y: 48 },
    { x: 40, y: 48 },
    { x: 60, y: 48 },
    { x: 76, y: 48 },
  ]
}

function coverage(mask: Uint8Array): Uint8Array {
  const output = new Uint8Array(mask.length)

  for (const [index, value] of mask.entries()) {
    output[index] = (value ?? 0) > 0 ? 1 : 0
  }

  return output
}

function iou(first: Uint8Array, second: Uint8Array): number {
  let intersection = 0
  let union = 0

  for (const [index, value] of first.entries()) {
    const other = second[index] ?? 0

    if (value === 1 && other === 1) {
      intersection += 1
    }

    if (value === 1 || other === 1) {
      union += 1
    }
  }

  if (union === 0) {
    return 1
  }

  return intersection / union
}

interface Centroid {
  x: number
  y: number
}

function centroid(mask: Uint8Array): Centroid {
  let count = 0
  let sumX = 0
  let sumY = 0

  for (const [index, value] of mask.entries()) {
    if (value !== 1) {
      continue
    }

    count += 1
    sumX += index % SIZE
    sumY += Math.floor(index / SIZE)
  }

  if (count === 0) {
    return { x: 0, y: 0 }
  }

  return { x: sumX / count, y: sumY / count }
}

function isWithin(rect: PaintedRect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

function coversChanges(
  painted: readonly PaintedRect[],
  before: Uint8Array,
  after: Uint8Array,
): boolean {
  for (const [index, value] of after.entries()) {
    if (value === before[index]) {
      continue
    }

    const x = index % SIZE
    const y = Math.floor(index / SIZE)

    if (
      !painted.some((rect) => {
        return isWithin(rect, x, y)
      })
    ) {
      return false
    }
  }

  return true
}

function previewAt(zoomScale: number, isErase: boolean) {
  const fake = fakeRenderer()
  const mask = baseMask()

  const live = createLiveStroke({
    renderer: fake.renderer,
    mask,
    width: SIZE,
    height: SIZE,
    radius: 7,
    hardness: 0.6,
    isErase,
    zoomScale,
  })

  if (live === null) {
    throw new Error('live stroke needs a renderer')
  }

  const points = pointsOf()

  live.dab(points[0] ?? { x: 0, y: 0 })

  for (const point of points.slice(1)) {
    live.extend(point)
  }

  const finished = live.finish()

  const applied = strokeMask({
    mask,
    width: SIZE,
    height: SIZE,
    points: finished,
    radius: 7,
    hardness: 0.6,
    isErase,
  })

  return { live, applied, fake, before: mask }
}

describe('mask preview matches the applied stroke', () => {
  for (const isErase of [false, true]) {
    for (const zoomScale of [0.25, 1, 4]) {
      it(`keeps ${isErase ? 'erase' : 'brush'} across zoom ${String(zoomScale)}`, () => {
        const { live, applied, fake, before } = previewAt(zoomScale, isErase)
        const preview = live.previewMask()

        expect(iou(coverage(preview), coverage(applied))).toBeGreaterThanOrEqual(0.99)
        expect(preview).toEqual(applied)
        expect(coversChanges(fake.painted, before, applied)).toBe(true)

        const previewCentroid = centroid(coverage(preview))
        const appliedCentroid = centroid(coverage(applied))

        const offset = Math.hypot(
          previewCentroid.x - appliedCentroid.x,
          previewCentroid.y - appliedCentroid.y,
        )

        expect(offset).toBeLessThanOrEqual(1)
      })
    }
  }

  it('restores the committed mask when the stroke is dropped', () => {
    const fake = fakeRenderer()

    const live = createLiveStroke({
      renderer: fake.renderer,
      mask: baseMask(),
      width: SIZE,
      height: SIZE,
      radius: 7,
      hardness: 0.6,
      isErase: true,
      zoomScale: 1,
    })

    if (live === null) {
      throw new Error('live stroke needs a renderer')
    }

    live.dab({ x: 48, y: 48 })
    live.clear()

    expect(fake.restored.length).toBeGreaterThan(0)
  })

  it('does not touch the committed mask before apply', () => {
    const fake = fakeRenderer()
    const mask = baseMask()
    const copy = mask.slice()

    const live = createLiveStroke({
      renderer: fake.renderer,
      mask,
      width: SIZE,
      height: SIZE,
      radius: 7,
      hardness: 0.6,
      isErase: true,
      zoomScale: 1,
    })

    if (live === null) {
      throw new Error('live stroke needs a renderer')
    }

    live.dab({ x: 48, y: 48 })
    live.extend({ x: 56, y: 48 })

    expect(mask).toEqual(copy)
    expect(fake.painted.length).toBeGreaterThan(0)
  })
})
