import { describe, expect, it } from 'vitest'

import { abByte, resizeAb } from '../src/server/tools/restore/color-lab.mjs'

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
