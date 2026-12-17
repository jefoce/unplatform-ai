import { describe, expect, it } from 'vitest'

import { inputTensorData, maskFromTensor } from '../src/server/tools/matting/input-tensor.mjs'

function rgb(): Uint8Array {
  return Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255])
}

describe('matting input tensor', () => {
  it('builds NCHW planes for a non square frame', () => {
    const data = inputTensorData({
      width: 2,
      height: 2,
      channels: 3,
      normalization: 'half',
      data: rgb(),
    })

    expect(data.length).toBe(3 * 2 * 2)
    // First red byte lands at the start of the red plane.
    expect(data[0]).toBeCloseTo(0.5, 5)
    // Green plane starts after one plane of four pixels.
    expect(data[4]).toBeCloseTo(-0.5, 5)
  })

  it('applies ImageNet mean and std for the imagenet normalization', () => {
    const data = inputTensorData({
      width: 1,
      height: 1,
      channels: 3,
      normalization: 'imagenet',
      data: Uint8Array.from([255, 128, 0]),
    })

    expect(data[0]).toBeCloseTo((1 - 0.485) / 0.229, 5)
    expect(data[1]).toBeCloseTo((128 / 255 - 0.456) / 0.224, 5)
    expect(data[2]).toBeCloseTo((0 - 0.406) / 0.225, 5)
  })

  it('centers at zero for the half normalization', () => {
    const data = inputTensorData({
      width: 1,
      height: 1,
      channels: 3,
      normalization: 'half',
      data: Uint8Array.from([255, 0, 128]),
    })

    expect(data[0]).toBeCloseTo(0.5, 5)
    expect(data[1]).toBeCloseTo(-0.5, 5)
    expect(data[2]).toBeCloseTo(128 / 255 - 0.5, 5)
  })
})

describe('matting mask tensor', () => {
  it('passes probabilities through and clamps them', () => {
    const mask = maskFromTensor(Float32Array.from([0, 0.25, 0.75, 1]))

    expect(Array.from(mask)).toEqual([0, 0.25, 0.75, 1])
  })

  it('applies the sigmoid to logits', () => {
    const mask = maskFromTensor(Float32Array.from([-4, 0, 4]))

    expect(mask[0]).toBeCloseTo(1 / (1 + Math.exp(4)), 5)
    expect(mask[1]).toBeCloseTo(0.5, 5)
    expect(mask[2]).toBeCloseTo(1 / (1 + Math.exp(-4)), 5)
  })
})
