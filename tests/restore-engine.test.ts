import { describe, expect, it } from 'vitest'

import { isGrayThumbnail, RESTORE_COLOR_LEVELS } from '../src/core/tools/restore-gate'
import { type ColorizeExecutor, colorizeImage } from '../src/server/tools/restore/colorize'
import { denoiseImage } from '../src/server/tools/restore/denoise'
import { restoreFaces } from '../src/server/tools/restore/faces'
import {
  applySimilarity,
  FFHQ_TEMPLATE,
  sampleChannel,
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

const SEAM_WIDTH = 2576
const SEAM_HEIGHT = 1440

function smoothImage(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      const wave = 128 + 90 * Math.sin(x / 37) * Math.cos(y / 53)

      data[index] = Math.round(wave)
      data[index + 1] = Math.round(255 - wave)
      data[index + 2] = Math.round((wave + 128) / 2)
      data[index + 3] = 255
    }
  }

  return { width, height, data }
}

function columnEnergy(
  image: { width: number; height: number; data: Uint8ClampedArray },
  x: number,
): number {
  let sum = 0

  for (let y = 0; y < image.height; y += 1) {
    const left = image.data[(y * image.width + x - 1) * 4] ?? 0
    const right = image.data[(y * image.width + x) * 4] ?? 0

    sum += Math.abs(right - left)
  }

  return sum / image.height
}

function seamIndices(width: number): number[] {
  const stride = 256 - 16
  const seams: number[] = []

  for (let start = stride; start < width; start += stride) {
    seams.push(start)
  }

  return seams
}

function meanOrZero(values: number[]): number {
  const total = values.reduce((sum, value) => {
    return sum + value
  }, 0)

  return values.length === 0 ? 0 : total / values.length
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

  it('interpolates a bilinear sample at a fractional point', () => {
    // Corner values, top row 0/100, bottom row 100/200, sampled at (0.25, 0.5).
    const image = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        0, 0, 0, 255, 100, 100, 100, 255, 100, 100, 100, 255, 200, 200, 200, 255,
      ]),
    }

    expect(sampleChannel({ image, x: 0.25, y: 0.5, channel: 0 })).toBeCloseTo(75, 6)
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

describe('restore denoise seams', () => {
  it('leaves no tile seam on a 2576x1440 pass', async () => {
    const image = smoothImage(SEAM_WIDTH, SEAM_HEIGHT)

    const out = await denoiseImage({
      image,
      executor: {
        async runTile(tile) {
          return tile
        },
      },
    })

    let maxDiff = 0

    for (const [index, value] of out.data.entries()) {
      maxDiff = Math.max(maxDiff, Math.abs(value - (image.data[index] ?? 0)))
    }

    expect(maxDiff).toBe(0)

    const seams = seamIndices(SEAM_WIDTH)
    const offsets = [-16, -12, -8, 8, 12, 16]

    const border = meanOrZero(
      seams.map((x) => {
        return columnEnergy(out, x)
      }),
    )

    const neighbours = meanOrZero(
      seams.flatMap((x) => {
        return offsets.map((offset) => {
          return columnEnergy(out, x + offset)
        })
      }),
    )

    expect(border).toBeLessThanOrEqual(neighbours * 1.1 + 0.001)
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
