import { describe, expect, it } from 'vitest'

import { isGrayThumbnail, RESTORE_COLOR_LEVELS } from '../src/core/tools/restore-gate'
import { type ColorizeExecutor, colorizeImage } from '../src/server/tools/restore/colorize'
import { denoiseImage } from '../src/server/tools/restore/denoise'
import { restoreFaces } from '../src/server/tools/restore/faces'
import {
  applySimilarity,
  FFHQ_TEMPLATE,
  solveSimilarity,
} from '../src/server/tools/restore/geometry'
import { joinLab } from '../src/server/tools/restore/lab'

const WIDTH = 80

const HEIGHT = 60

function grayImage(): { width: number; height: number; data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4)

  for (let index = 0; index < WIDTH * HEIGHT; index += 1) {
    const value = (index * 3) % 256

    data[index * 4] = value
    data[index * 4 + 1] = value
    data[index * 4 + 2] = value
    data[index * 4 + 3] = 255
  }

  return { width: WIDTH, height: HEIGHT, data }
}

const copyColorizer: ColorizeExecutor = {
  async run(gray) {
    return {
      width: gray.width,
      height: gray.height,
      data: new Uint8Array(gray.width * gray.height * 2),
    }
  },
}

describe('restore geometry', () => {
  it('recovers a hand computed similarity from two points', () => {
    const transform = solveSimilarity({
      source: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      target: [
        { x: 5, y: 3 },
        { x: 25, y: 3 },
      ],
    })

    const mapped = applySimilarity({ x: 10, y: 10 }, transform)

    expect(transform.a).toBeCloseTo(2, 6)
    expect(transform.b).toBeCloseTo(0, 6)
    expect(transform.tx).toBeCloseTo(5, 6)
    expect(transform.ty).toBeCloseTo(3, 6)
    expect(mapped.x).toBeCloseTo(25, 6)
    expect(mapped.y).toBeCloseTo(23, 6)
  })

  it('maps the FFHQ template onto itself', () => {
    const transform = solveSimilarity({ source: FFHQ_TEMPLATE, target: FFHQ_TEMPLATE })

    for (const point of FFHQ_TEMPLATE) {
      const mapped = applySimilarity(point, transform)

      expect(mapped.x).toBeCloseTo(point.x, 6)
      expect(mapped.y).toBeCloseTo(point.y, 6)
    }
  })
})

describe('restore denoise and faces size', () => {
  it('keeps the source size through the tile pass', async () => {
    const image = grayImage()

    const out = await denoiseImage({
      image,
      executor: {
        async runTile(tile) {
          return tile
        },
      },
    })

    expect(out.width).toBe(WIDTH)
    expect(out.height).toBe(HEIGHT)
  })

  it('keeps the source size with a mock face', async () => {
    const image = grayImage()

    const result = await restoreFaces({
      image,
      detector: {
        async detect() {
          return [
            {
              box: { x: 10, y: 10, width: 60, height: 40 },
              landmarks: FFHQ_TEMPLATE.map((point) => {
                return { x: point.x * 0.1 + 10, y: point.y * 0.1 + 10 }
              }),
            },
          ]
        },
      },
      generator: {
        async run(crop) {
          return crop
        },
      },
    })

    expect(result.image.width).toBe(WIDTH)
    expect(result.image.height).toBe(HEIGHT)
    expect(result.faces).toHaveLength(1)
  })

  it('returns the source unchanged when the detector finds no face', async () => {
    const image = grayImage()

    const result = await restoreFaces({
      image,
      detector: {
        async detect() {
          return []
        },
      },
      generator: {
        async run(crop) {
          return crop
        },
      },
    })

    expect(result.faces).toHaveLength(0)
    expect(result.image).toEqual(image)
  })
})

describe('restore colorize L channel', () => {
  it('keeps L byte identical in the Lab join', () => {
    const l = new Uint8Array(WIDTH * HEIGHT)

    for (let index = 0; index < l.length; index += 1) {
      l[index] = index % 256
    }

    const joined = joinLab({
      width: WIDTH,
      height: HEIGHT,
      l,
      ab: new Uint8Array(WIDTH * HEIGHT * 2).fill(200),
    })

    for (const [index, element] of l.entries()) {
      expect(joined.data[index * 3]).toBe(element)
    }
  })

  it('keeps the source size through the model', async () => {
    const image = grayImage()
    const out = await colorizeImage({ image, executor: copyColorizer })

    expect(out.width).toBe(WIDTH)
    expect(out.height).toBe(HEIGHT)
  })
})

describe('restore color gate', () => {
  it('reads a gray thumbnail as gray and a colored one as color', () => {
    const gray = new Uint8Array(64 * 64 * 3).fill(120)
    const color = new Uint8Array(64 * 64 * 3)

    for (let index = 0; index < color.length; index += 3) {
      color[index] = 240
      color[index + 1] = 10
      color[index + 2] = 90
    }

    expect(isGrayThumbnail({ data: gray, channels: 3 })).toBe(true)
    expect(isGrayThumbnail({ data: color, channels: 3 })).toBe(false)
    expect(RESTORE_COLOR_LEVELS).toBe(2)
  })
})
