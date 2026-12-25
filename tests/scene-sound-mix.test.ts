import { describe, expect, it } from 'vitest'

import { mixIn, type StereoMix } from '../src/core/scene/sound-mix'

function newMix(): StereoMix {
  return [new Float32Array(4), new Float32Array(4)]
}

describe('mixing', () => {
  const AT_START = { sampleRate: 1, start: 0, from: 0, seconds: 4 }

  it('keeps left and right, and folds surround sound into them', () => {
    const stereo = newMix()
    const surround = newMix()

    const channels = [1, 2, 4, 9, 8, 16].map((level) => {
      return new Float32Array(4).fill(level)
    })

    mixIn({ ...AT_START, mix: stereo, channels: channels.slice(0, 2) })
    mixIn({ ...AT_START, mix: surround, channels })

    expect([stereo[0][0], stereo[1][0]]).toEqual([1, 2])
    expect(surround[0][0]).toBeCloseTo(1 + (4 + 8) * Math.SQRT1_2, 4)
    expect(surround[1][0]).toBeCloseTo(2 + (4 + 16) * Math.SQRT1_2, 4)
  })

  it('stays inside the clip and inside the file', () => {
    const mix = newMix()
    const channels = [Float32Array.of(1, 2, 3)]

    mixIn({ mix, channels, sampleRate: 1, start: 3, from: 1, seconds: 9 })
    mixIn({ mix, channels, sampleRate: 1, start: 0, from: 2, seconds: 9 })
    expect([...mix[0]]).toEqual([3, 0, 0, 2])
  })
})
