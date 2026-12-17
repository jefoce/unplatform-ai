// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { MaskArea } from '@/core/mask/areas'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { areasFromMasks } from '@/features/tools/mask/mask-area-model'

const WIDTH = 4
const HEIGHT = 4

function maskWith(points: Array<[number, number]>): Uint8Array {
  const mask = new Uint8Array(WIDTH * HEIGHT)

  for (const [x, y] of points) {
    mask[y * WIDTH + x] = 255
  }

  return mask
}

function storedArea(patch: Partial<MaskArea>): MaskArea {
  return {
    id: 'area-one',
    shape: 'brush',
    rect: null,
    maskFile: 'mask-0.png',
    refId: 'ref-1',
    refVersionId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  }
}

function restoredOf(mask: Uint8Array, area: MaskArea | undefined) {
  return areasFromMasks({
    masks: [mask],
    width: WIDTH,
    height: HEIGHT,
    sourceAreas: area === undefined ? undefined : [area],
  })[0]
}

beforeEach(() => {
  useMaskRegionsStore.setState({ regions: [] })
})

describe('mask area ref placement', () => {
  it('restores the stored placement as an editable box', () => {
    const placement = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }

    const area = restoredOf(maskWith([[0, 0]]), storedArea({ shape: 'brush', rect: placement }))

    expect(area?.shape).toBe('rect')
    expect(area?.rect).toEqual(placement)
    expect(area?.refId).toBe('ref-1')
  })

  it('gives an old area ref the painted bounds as its box', () => {
    const area = restoredOf(
      maskWith([
        [1, 1],
        [2, 2],
      ]),
      storedArea({ shape: 'brush', rect: null }),
    )

    expect(area?.shape).toBe('rect')
    expect(area?.rect).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
  })

  it('gives an empty old area ref a centered default box', () => {
    const area = restoredOf(maskWith([]), storedArea({ shape: 'brush', rect: null }))

    expect(area?.shape).toBe('rect')
    expect(area?.rect).toEqual({ x: 0.375, y: 0.375, w: 0.25, h: 0.25 })
  })

  it('keeps a brush area without a ref as a badge', () => {
    const area = restoredOf(maskWith([[1, 1]]), storedArea({ shape: 'brush', refId: null }))

    expect(area?.shape).toBe('brush')
    expect(area?.rect).toBeNull()
  })
})
