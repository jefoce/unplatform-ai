import { describe, expect, it } from 'vitest'

import { IMAGE_REFERENCE_MAX_SIDE_PX, MASK_AREA_CONTEXT } from '@/core/constants'
import { areaFrameFor, fullFrameFor, toFramePoint, toSourcePoint } from '@/core/mask/frame'

describe('mask frame', () => {
  it('pads a 7:3 source to 16:9 vertically', () => {
    const frame = fullFrameFor({ source: { width: 1568, height: 672 }, aspect: '16:9' })

    expect(frame.mode).toBe('full-frame')
    expect(frame.frameWidth).toBe(1568)
    expect(frame.frameHeight).toBe(882)
    expect(frame.padX).toBe(0)
    expect(frame.padY).toBe(105)
  })

  it('pads a square source to 16:9 sideways', () => {
    const frame = fullFrameFor({ source: { width: 900, height: 900 }, aspect: '16:9' })

    expect(frame.frameWidth).toBe(1600)
    expect(frame.frameHeight).toBe(900)
    expect(frame.padX).toBe(350)
    expect(frame.padY).toBe(0)
  })

  it('leaves a matching aspect unpadded', () => {
    const portrait = fullFrameFor({ source: { width: 720, height: 1280 }, aspect: '9:16' })
    const landscape = fullFrameFor({ source: { width: 1568, height: 882 }, aspect: '16:9' })

    expect(portrait.frameWidth).toBe(720)
    expect(portrait.frameHeight).toBe(1280)
    expect(portrait.padX).toBe(0)
    expect(portrait.padY).toBe(0)
    expect(landscape.padX).toBe(0)
    expect(landscape.padY).toBe(0)
  })

  it('maps a source point to the frame and back within one pixel', () => {
    const frames = [
      fullFrameFor({ source: { width: 1568, height: 672 }, aspect: '16:9' }),
      fullFrameFor({ source: { width: 900, height: 900 }, aspect: '16:9' }),
      areaFrameFor({
        source: { width: 1568, height: 672 },
        box: { x: 1000, y: 300, width: 200, height: 150 },
      }),
    ]

    const point = { x: 1111, y: 333 }

    for (const frame of frames) {
      const back = toSourcePoint({ frame, point: toFramePoint({ frame, point }) })

      expect(Math.abs(back.x - point.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(back.y - point.y)).toBeLessThanOrEqual(1)
    }
  })

  it('maps an area frame through its context box', () => {
    const frame = areaFrameFor({
      source: { width: 1200, height: 800 },
      box: { x: 300, y: 200, width: 250, height: 160 },
    })

    const local = toFramePoint({ frame, point: { x: 320, y: 240 } })

    expect(frame.mode).toBe('area-crop')
    expect(frame.box).toEqual({ x: 237, y: 160, width: 376, height: 240 })
    expect(local).toEqual({ x: 83, y: 80 })
    expect(toSourcePoint({ frame, point: local })).toEqual({ x: 320, y: 240 })
  })
})

const SOURCE = { width: 160, height: 120 }
const REGION = { x: 40, y: 30, width: 80, height: 70 }

function contextOf(
  box: { x: number; y: number; width: number; height: number },
  region: { x: number; y: number; width: number; height: number },
) {
  return {
    left: region.x - box.x,
    right: box.x + box.width - (region.x + region.width),
    top: region.y - box.y,
    bottom: box.y + box.height - (region.y + region.height),
  }
}

describe('area crop context', () => {
  it('keeps at least 25 percent context each side for an in-bounds crop', () => {
    const frame = areaFrameFor({ source: SOURCE, box: REGION })
    const box = frame.box ?? REGION
    const context = contextOf(box, REGION)

    expect(context.left).toBeGreaterThanOrEqual(Math.ceil(REGION.width * MASK_AREA_CONTEXT))
    expect(context.right).toBeGreaterThanOrEqual(Math.ceil(REGION.width * MASK_AREA_CONTEXT))
    expect(context.top).toBeGreaterThanOrEqual(Math.ceil(REGION.height * MASK_AREA_CONTEXT))
    expect(context.bottom).toBeGreaterThanOrEqual(Math.ceil(REGION.height * MASK_AREA_CONTEXT))
    expect(box).toEqual({ x: 20, y: 12, width: 120, height: 106 })
    expect(frame.frameWidth).toBe(120)
    expect(frame.frameHeight).toBe(106)
  })

  it('clamps context at the source boundary', () => {
    const region = { x: 5, y: 4, width: 50, height: 40 }
    const frame = areaFrameFor({ source: SOURCE, box: region })

    expect(frame.box).toEqual({ x: 0, y: 0, width: 68, height: 54 })
    expect(frame.frameWidth).toBe(68)
    expect(frame.frameHeight).toBe(54)
  })

  it('caps an oversized crop at the request side limit', () => {
    const region = { x: 600, y: 400, width: 1400, height: 900 }
    const frame = areaFrameFor({ source: { width: 2600, height: 1800 }, box: region })
    const box = frame.box ?? region

    expect(frame.frameWidth).toBeLessThanOrEqual(IMAGE_REFERENCE_MAX_SIDE_PX)
    expect(frame.frameHeight).toBeLessThanOrEqual(IMAGE_REFERENCE_MAX_SIDE_PX)
    expect(box.width).toBe(IMAGE_REFERENCE_MAX_SIDE_PX)
    expect(box.x).toBeLessThanOrEqual(region.x)
    expect(box.y).toBeLessThanOrEqual(region.y)
    expect(box.x + box.width).toBeGreaterThanOrEqual(region.x + region.width)
    expect(box.y + box.height).toBeGreaterThanOrEqual(region.y + region.height)
  })

  it('keeps the roundtrip exact for every expanded frame', () => {
    const frames = [
      areaFrameFor({ source: SOURCE, box: REGION }),
      areaFrameFor({
        source: { width: 2600, height: 1800 },
        box: { x: 600, y: 400, width: 1400, height: 900 },
      }),
    ]

    for (const frame of frames) {
      const box = frame.box

      if (box === null) {
        throw new Error('area frame box is missing')
      }

      const points = [
        { x: box.x, y: box.y },
        { x: box.x + box.width - 1, y: box.y + box.height - 1 },
      ]

      for (const point of points) {
        const local = toFramePoint({ frame, point })
        const back = toSourcePoint({ frame, point: local })

        expect(local.x).toBeGreaterThanOrEqual(0)
        expect(local.y).toBeGreaterThanOrEqual(0)
        expect(local.x).toBeLessThan(frame.frameWidth)
        expect(local.y).toBeLessThan(frame.frameHeight)
        expect(back).toEqual(point)
      }
    }
  })
})
