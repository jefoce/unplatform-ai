import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  abByte,
  colorizeFromAb,
  lChannel,
  resizeAb,
} from '../src/server/tools/restore/color-lab.mjs'

interface Rgba {
  width: number
  height: number
  data: Uint8ClampedArray
}

function neutralAb(width: number, height: number): Uint8Array {
  return new Uint8Array(width * height * 2).fill(abByte(0))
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
    const width = 256
    const data = new Uint8ClampedArray(width * 4)

    for (let index = 0; index < width; index += 1) {
      data[index * 4] = index
      data[index * 4 + 1] = index
      data[index * 4 + 2] = index
      data[index * 4 + 3] = 255
    }

    const image = { width, height: 1, data }

    expect(await lOf(image)).toEqual([...lChannel(image)])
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
