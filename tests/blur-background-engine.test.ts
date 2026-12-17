import { describe, expect, it } from 'vitest'

import {
  blurPixels,
  blurRadii,
  type DepthMap,
  focusDepth,
  normalizeDepth,
  type RgbaImage,
} from '@/server/tools/blur-background/engine'

const WIDTH = 200
const HEIGHT = 80

function checkerImage(): RgbaImage {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const index = (y * WIDTH + x) * 4
      const value = (x + y) % 2 === 0 ? 0 : 255

      data[index] = value
      data[index + 1] = value
      data[index + 2] = value
      data[index + 3] = 255
    }
  }

  return { data, width: WIDTH, height: HEIGHT }
}

function splitDepth(): DepthMap {
  const data = new Float32Array(WIDTH * HEIGHT)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      data[y * WIDTH + x] = x < WIDTH / 2 ? 0.9 : 0.1
    }
  }

  return { data, width: WIDTH, height: HEIGHT }
}

function pixelAt(buffer: Buffer, x: number, y: number): number[] {
  const index = (y * WIDTH + x) * 4

  return [buffer[index] ?? 0, buffer[index + 1] ?? 0, buffer[index + 2] ?? 0]
}

describe('blur background engine', () => {
  it('returns the source bytes at slider zero', async () => {
    const image = checkerImage()
    const result = await blurPixels({ image, depth: splitDepth(), strength: 0 })

    expect(result.equals(image.data)).toBe(true)
  })

  it('blurs only the far half of a split depth map', async () => {
    const image = checkerImage()
    const result = await blurPixels({ image, depth: splitDepth(), strength: 100 })

    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < 80; x += 1) {
        expect(pixelAt(result, x, y)).toEqual(pixelAt(image.data, x, y))
      }
    }

    let changed = 0

    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 120; x < WIDTH; x += 1) {
        if (pixelAt(result, x, y).join() !== pixelAt(image.data, x, y).join()) {
          changed += 1
        }
      }
    }

    expect(changed).toBeGreaterThan(0)
  })

  it('focuses on the 90th percentile and normalizes to 0..1', () => {
    const depth: DepthMap = {
      data: new Float32Array([0, 0.2, 0.4, 0.6, 0.8, 1, 1, 1, 1, 1]),
      width: 10,
      height: 1,
    }

    const normalized = normalizeDepth(depth.data)

    expect(Math.min(...normalized)).toBe(0)
    expect(Math.max(...normalized)).toBe(1)
    expect(focusDepth(depth.data)).toBe(1)
  })

  it('swaps the sharp half when the focus slider moves', async () => {
    const image = checkerImage()

    const near = await blurPixels({
      image,
      depth: splitDepth(),
      strength: 100,
      focus: 0,
    })

    const far = await blurPixels({
      image,
      depth: splitDepth(),
      strength: 100,
      focus: 100,
    })

    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < 80; x += 1) {
        expect(pixelAt(near, x, y)).toEqual(pixelAt(image.data, x, y))
      }
    }

    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 120; x < WIDTH; x += 1) {
        expect(pixelAt(far, x, y)).toEqual(pixelAt(image.data, x, y))
      }
    }
  })

  it('grows the radius with distance from focus', () => {
    const depth = new Float32Array([0.9, 0.5, 0.1])
    const radii = blurRadii({ depth, focus: 0.9, maxRadius: 4 })

    expect(radii[0]).toBe(0)
    expect(radii[1] ?? 0).toBeGreaterThan(0)
    expect(radii[2] ?? 0).toBe(4)
  })
})
