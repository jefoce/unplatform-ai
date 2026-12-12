import { describe, expect, it } from 'vitest'

import { inputTensorData } from '@/server/tools/matting/input-tensor.mjs'

const PIXELS = new Uint8Array([255, 0, 0, 0, 255, 0])

describe('inputTensorData', () => {
  it('reads RGB bytes from the transferred ArrayBuffer', () => {
    const data = inputTensorData({
      width: 2,
      height: 1,
      channels: 3,
      normalization: 'half',
      data: PIXELS.buffer,
    })

    expect(Array.from(data)).toEqual([0.5, -0.5, -0.5, 0.5, -0.5, -0.5])
  })

  it('reads the same values from a typed array', () => {
    const data = inputTensorData({
      width: 2,
      height: 1,
      channels: 3,
      normalization: 'half',
      data: PIXELS,
    })

    expect(Array.from(data)).toEqual([0.5, -0.5, -0.5, 0.5, -0.5, -0.5])
  })

  it('applies ImageNet statistics per channel', () => {
    const data = inputTensorData({
      width: 2,
      height: 1,
      channels: 3,
      normalization: 'imagenet',
      data: PIXELS.buffer,
    })

    expect(data[0]).toBeCloseTo((1 - 0.485) / 0.229)
    expect(data[1]).toBeCloseTo(-0.485 / 0.229)
    expect(data[2]).toBeCloseTo(-0.456 / 0.224)
    expect(data[3]).toBeCloseTo((1 - 0.456) / 0.224)
    expect(data[4]).toBeCloseTo(-0.406 / 0.225)
    expect(data[5]).toBeCloseTo(-0.406 / 0.225)
  })
})
