import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  abByte,
  colorizeFromAb,
  joinLab,
  lChannel,
  resizeAb,
} from '../src/server/tools/restore/color-lab.mjs'

interface Rgba {
  width: number
  height: number
  data: Uint8ClampedArray
}

function abPlane(width: number, height: number, a: number, b: number): Uint8Array {
  const data = new Uint8Array(width * height * 2)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 2] = abByte(a)
    data[index * 2 + 1] = abByte(b)
  }

  return data
}

function neutralAb(width: number, height: number): Uint8Array {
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

describe('DDColor ab decode', () => {
  it('adds the 128 Lab offset for every value', () => {
    const table: Array<[number, number]> = [
      [-128, 0],
      [-40, 88],
      [-1, 127],
      [0, 128],
      [1, 129],
      [40, 168],
      [127, 255],
    ]

    for (const [raw, byte] of table) {
      expect(abByte(raw)).toBe(byte)
    }
  })
})

describe('two plane ab resize', () => {
  it('keeps both planes through a gradient resize', async () => {
    const width = 8
    const height = 8
    const plane = width * height
    const data = new Uint8Array(plane * 2)

    for (let index = 0; index < plane; index += 1) {
      data[index] = 200
      data[plane + index] = (index % width) * 32
    }

    const out = await resizeAb({ data, width, height, outWidth: 4, outHeight: 4 })
    const outPlane = 16

    for (let index = 0; index < outPlane; index += 1) {
      expect(out[index]).toBeGreaterThanOrEqual(199)
      expect(out[index]).toBeLessThanOrEqual(201)
    }

    // b is a left to right gradient, so it must not flatten to one value.
    expect(out[outPlane]).toBeLessThan(40)
    expect(out[outPlane + 3]).toBeGreaterThan(180)
  })
})
