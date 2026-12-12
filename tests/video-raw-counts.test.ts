import { describe, expect, it } from 'vitest'

import { assertRawFrameCounts } from '@/server/tools/video/raw-matting'

describe('assertRawFrameCounts', () => {
  it('accepts counts that match the source', () => {
    expect(() => {
      assertRawFrameCounts({ decoded: 24, encoded: 24, totalFrames: 24 })
    }).not.toThrow()
  })

  it('allows one frame of slack', () => {
    expect(() => {
      assertRawFrameCounts({ decoded: 23, encoded: 25, totalFrames: 24 })
    }).not.toThrow()
  })

  it('rejects a decode that produced no frames', () => {
    expect(() => {
      assertRawFrameCounts({ decoded: 0, encoded: 0, totalFrames: 24 })
    }).toThrow('The video decode produced no frames')
  })

  it('rejects a decoded count off by more than one', () => {
    expect(() => {
      assertRawFrameCounts({ decoded: 10, encoded: 10, totalFrames: 24 })
    }).toThrow('Decoded 10 frames, expected 24')
  })

  it('rejects an encoded count off by more than one', () => {
    expect(() => {
      assertRawFrameCounts({ decoded: 24, encoded: 10, totalFrames: 24 })
    }).toThrow('Encoded 10 frames, expected 24')
  })
})
