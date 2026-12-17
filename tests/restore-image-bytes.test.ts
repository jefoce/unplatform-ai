import { describe, expect, it } from 'vitest'

import { rgbBuffer, rgbBytes } from '../src/server/tools/onnx/image-bytes.mjs'

// Four gray pixels of an interleaved three channel frame.
const RGB_FRAME = new Uint8ClampedArray([10, 10, 10, 20, 20, 20, 30, 30, 30, 40, 40, 40])

describe('rgbBuffer', () => {
  it('passes a three channel frame to the model unchanged', () => {
    const buffer = rgbBuffer({ width: 4, height: 1, data: RGB_FRAME })

    expect([...new Uint8Array(buffer)]).toEqual([...RGB_FRAME])
  })

  it('corrupts the same frame under the four byte stride', () => {
    const bytes = rgbBytes({ width: 4, height: 1, data: RGB_FRAME })

    expect([...bytes]).toEqual([10, 10, 10, 20, 20, 30, 30, 40, 40, 0, 0, 0])
  })
})
