import { describe, expect, it } from 'vitest'

import { transformMaskRect } from '@/features/tools/mask/mask-area-geometry'
import { areaOf, maskOfArea, withMask } from '@/features/tools/mask/mask-area-model'

const WIDTH = 4
const HEIGHT = 4

function maskWith(value: number): Uint8Array {
  const mask = new Uint8Array(WIDTH * HEIGHT)

  mask[0] = value

  return mask
}

describe('mask area buffers', () => {
  it('keeps brush strokes on a rect layer after switching away', () => {
    const rectMask = maskWith(0)

    const first = areaOf({
      shape: 'rect',
      rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
      mask: rectMask,
      refId: null,
      refVersionId: null,
      prompt: '',
    })

    const second = areaOf({
      shape: 'brush',
      rect: null,
      mask: maskWith(9),
      refId: null,
      refVersionId: null,
      prompt: '',
    })

    rectMask[0] = 7

    const persisted = withMask({ areas: [first, second], id: first.id, mask: rectMask })
    const [persistedArea] = persisted

    if (persistedArea === undefined) {
      throw new Error('The first area is missing')
    }

    const reloaded = maskOfArea({ area: persistedArea, width: WIDTH, height: HEIGHT })

    expect(reloaded?.[0]).toBe(7)
  })

  it('builds a rect mask when the layer has no buffer', () => {
    const area = areaOf({
      shape: 'rect',
      rect: { x: 0, y: 0, w: 0.5, h: 0.5 },
      mask: null,
      refId: null,
      refVersionId: null,
      prompt: '',
    })

    const mask = maskOfArea({ area, width: WIDTH, height: HEIGHT })

    expect(mask?.[0]).toBe(255)
    expect(mask?.[3]).toBe(0)
  })

  it('moves the painted mask with a ref box instead of wiping it', () => {
    const mask = new Uint8Array(WIDTH * HEIGHT)

    mask[0] = 255

    const moved = transformMaskRect({
      mask,
      width: WIDTH,
      height: HEIGHT,
      from: { x: 0, y: 0, w: 0.5, h: 0.5 },
      to: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    })

    expect(moved[0]).toBe(0)
    expect(moved[2 * WIDTH + 2]).toBe(255)
  })
})
