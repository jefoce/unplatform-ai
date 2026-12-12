import { describe, expect, it } from 'vitest'

import { greenFrameBytes } from '@/server/tools/matting/green-frame.mjs'

describe('matting worker green composite', () => {
  it('keeps the subject and fills the rest with green', async () => {
    const original = {
      width: 2,
      height: 2,
      channels: 3,
      data: new Uint8Array([10, 20, 30, 10, 20, 30, 10, 20, 30, 10, 20, 30]).buffer,
    }

    const mask = { width: 2, height: 2, data: new Float32Array([1, 1, 0, 0]).buffer }

    const frame = await greenFrameBytes({
      original,
      mask,
      content: null,
      kernel: 'nearest',
      edge: 'hard',
      green: [0, 255, 0],
      alphaMin: 32,
      hardThreshold: 0.5,
    })

    const pixels = new Uint8Array(frame)

    expect([...pixels.slice(0, 3)]).toEqual([10, 20, 30])
    expect([...pixels.slice(3, 6)]).toEqual([10, 20, 30])
    expect([...pixels.slice(6, 9)]).toEqual([0, 255, 0])
    expect([...pixels.slice(9, 12)]).toEqual([0, 255, 0])
  })
})
