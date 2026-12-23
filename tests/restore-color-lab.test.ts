import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  colorizeFromAb,
  colorizeRgba,
  joinLab,
  lChannel,
  resizeAb,
  rgbaToLab,
} from '../src/server/tools/restore/color-lab.mjs'
import {
  chromaPercentile,
  haloRatio,
  stripeRatio,
} from '../src/server/tools/restore/color-metrics.mjs'

interface Rgba {
  width: number
  height: number
  data: Uint8ClampedArray
}

function abPlane(width: number, height: number, a: number, b: number): Float32Array {
  const data = new Float32Array(width * height * 2)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 2] = a
    data[index * 2 + 1] = b
  }

  return data
}

function neutralAb(width: number, height: number): Float32Array {
  return abPlane(width, height, 0, 0)
}

function tonalRow(width: number): Rgba {
  const data = new Uint8ClampedArray(width * 4)

  for (let index = 0; index < width; index += 1) {
    data[index * 4] = index
    data[index * 4 + 1] = index
    data[index * 4 + 2] = index
    data[index * 4 + 3] = 255
  }

  return { width, height: 1, data }
}

async function lOf(image: Rgba): Promise<number[]> {
  const out = await colorizeFromAb({
    width: image.width,
    height: image.height,
    l: lChannel(image),
    ab: { width: image.width, height: image.height, data: neutralAb(image.width, image.height) },
  })

  return [...lChannel(out)]
}

describe('colorize keeps the source L', () => {
  it('keeps every L byte on a tonal gradient', async () => {
    const image = tonalRow(256)

    expect(await lOf(image)).toEqual([...lChannel(image)])
  })

  it('keeps the source Lab L byte under strong chroma', () => {
    const width = 64
    const image = tonalRow(width)
    const l = lChannel(image)
    const joined = joinLab({ width, height: 1, l, ab: abPlane(width, 1, 60, 30) })

    for (let index = 0; index < width; index += 1) {
      expect(joined.data[index * 3]).toBe(l[index])
    }
  })

  it('lets recomputed luma drift when strong chroma clips the gamut', async () => {
    const width = 64
    const image = tonalRow(width)
    const l = lChannel(image)

    const out = await colorizeFromAb({
      width,
      height: 1,
      l,
      ab: { width, height: 1, data: abPlane(width, 1, 60, 30) },
    })

    const after = lChannel(out)

    const meanDrift =
      after.reduce((sum, value, index) => {
        return sum + Math.abs(value - (l[index] ?? 0))
      }, 0) / after.length

    expect(meanDrift).toBeGreaterThan(0)
  })

  it('keeps the L bytes of the gray fixture', async () => {
    const { data, info } = await sharp('tests/fixtures/engines/gray-face.jpg')
      .resize({ width: 64 })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const image = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) }

    expect(await lOf(image)).toEqual([...lChannel(image)])
  })
})

describe('colorize keeps predicted ab in float', () => {
  it('keeps fractional ab values and their order through the resize', () => {
    const values = [10.25, -4.5, 20.5, -6.75, 30.125, 7.5, -8.25, 1.5]

    const out = resizeAb({
      data: new Float32Array(values),
      width: 2,
      height: 2,
      outWidth: 2,
      outHeight: 2,
    })

    expect(out).toBeInstanceOf(Float32Array)

    for (const [index, value] of values.entries()) {
      expect(out[index]).toBeCloseTo(value, 4)
    }
  })

  it('does not clamp ab to the old byte range', () => {
    const out = resizeAb({
      data: new Float32Array([140, -150, 141, -151, 142, -152, 143, -153]),
      width: 2,
      height: 2,
      outWidth: 2,
      outHeight: 2,
    })

    expect(out[0]).toBeCloseTo(140, 4)
    expect(out[1]).toBeCloseTo(-150, 4)
    expect(out[4]).toBeCloseTo(142, 4)
    expect(out[5]).toBeCloseTo(-152, 4)
  })
})

describe('stripe detector', () => {
  it('flags a plane striped by row', () => {
    const width = 32
    const height = 32
    const data = new Float32Array(width * height)

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        data[y * width + x] = (y % 2) * 40
      }
    }

    expect(stripeRatio(data, width, height)).toBeGreaterThan(1.5)
  })

  it('accepts a plane that only changes left to right', () => {
    const width = 32
    const height = 32
    const data = new Float32Array(width * height)

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        data[y * width + x] = (x / width) * 20
      }
    }

    expect(stripeRatio(data, width, height)).toBeLessThanOrEqual(1.5)
  })
})

describe('two plane ab resize', () => {
  it('keeps both planes interleaved through a gradient resize', () => {
    const width = 8
    const height = 8
    const plane = width * height
    const data = new Float32Array(plane * 2)

    for (let index = 0; index < plane; index += 1) {
      data[index * 2] = 10
      data[index * 2 + 1] = (index % width) * 8 - 28
    }

    const out = resizeAb({ data, width, height, outWidth: 4, outHeight: 4 })
    const outPlane = 16

    for (let index = 0; index < outPlane; index += 1) {
      expect(out[index * 2]).toBeCloseTo(10, 3)
    }

    // b is a left to right gradient, so it must not flatten to one value.
    expect(out[0 * 2 + 1]).toBeLessThan(out[3 * 2 + 1] ?? 0)
    expect(out[outPlane * 2 - 1]).toBeGreaterThan(-28)
  })
})

function flatImage(width: number, height: number, value: number): Rgba {
  const data = new Uint8ClampedArray(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = value
    data[index * 4 + 1] = value
    data[index * 4 + 2] = value
    data[index * 4 + 3] = 255
  }

  return { width, height, data }
}

function edgeImage(width: number, height: number): Rgba {
  const data = new Uint8ClampedArray(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = x < width / 2 ? 40 : 220
      const index = (y * width + x) * 4

      data[index] = value
      data[index + 1] = value
      data[index + 2] = value
      data[index + 3] = 255
    }
  }

  return { width, height, data }
}

function abEdge(width: number, height: number, a: number, b: number): Float32Array {
  const data = new Float32Array(width * height * 2)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const isColor = x < width / 2

      data[index * 2] = isColor ? a : 0
      data[index * 2 + 1] = isColor ? b : 0
    }
  }

  return data
}

function abPlateau(width: number, height: number, high: number, low: number): Float32Array {
  const data = new Float32Array(width * height * 2)

  for (let index = 0; index < width * height; index += 1) {
    const value = index % width < width / 2 ? low : high

    data[index * 2] = value
    data[index * 2 + 1] = value
  }

  return data
}

// The reference fixtures sit at halo 1.32 and chroma p99 63 to 82 before the
// fix. These targets are the ideal the same edge and tail must reach after it.
const HALO_MAX = 1.05
const CHROMA_P99_MAX = 80

describe('colorize quality', () => {
  it('does not bleed chroma across a strong L edge', async () => {
    const image = edgeImage(256, 256)

    const out = await colorizeRgba({ image, modelSide: 64 }, async () => {
      return { width: 64, height: 64, data: abEdge(64, 64, 40, 60) }
    })

    expect(haloRatio(rgbaToLab(out))).toBeLessThanOrEqual(HALO_MAX)
  })

  it('soft-limits the oversaturated chroma tail', async () => {
    const image = flatImage(256, 256, 128)

    const out = await colorizeRgba({ image, modelSide: 64 }, async () => {
      return { width: 64, height: 64, data: abPlateau(64, 64, 75, 15) }
    })

    expect(chromaPercentile(rgbaToLab(out), 0.99)).toBeLessThanOrEqual(CHROMA_P99_MAX)
  })
})
