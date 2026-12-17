import { describe, expect, it } from 'vitest'

import {
  isOverSmoothFps,
  smoothModeOptions,
  smoothOutputFps,
} from '../src/core/tools/smooth-motion-rules'
import { isSceneCut, timestepsFor } from '../src/server/tools/smooth-motion/interpolate'

function thumb(value: number): Uint8Array {
  return new Uint8Array(64 * 64).fill(value)
}

describe('smooth motion mode rules', () => {
  it('doubles the rate on 2x, quadruples on 4x and keeps the rate on slow', () => {
    expect(smoothOutputFps(24, '2x')).toBe(48)
    expect(smoothOutputFps(24, '4x')).toBe(96)
    expect(smoothOutputFps(24, 'slow')).toBe(24)
  })

  it('disables a row over 120 fps and names the reason', () => {
    expect(isOverSmoothFps({ sourceFps: 61, mode: '2x' })).toBe(true)

    const options = smoothModeOptions(24)
    const high = smoothModeOptions(61)

    expect(
      options.every((option) => {
        return option.enabled
      }),
    ).toBe(true)

    expect(high[0]?.enabled).toBe(false)
    expect(high[0]?.reason).toBe('Over 120 fps')
  })

  it('uses the RIFE timesteps each mode needs', () => {
    expect(timestepsFor({ mode: '2x' })).toEqual([0.5])
    expect(timestepsFor({ mode: '4x' })).toEqual([0.25, 0.5, 0.75])
    expect(timestepsFor({ mode: 'slow' })).toEqual([0.5])
  })
})

describe('smooth motion scene cut', () => {
  it('keeps a steady pair and cuts a hard change', () => {
    expect(isSceneCut({ first: thumb(40), second: thumb(41) })).toBe(false)
    expect(isSceneCut({ first: thumb(0), second: thumb(255) })).toBe(true)
  })
})
