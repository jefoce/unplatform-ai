import { describe, expect, it } from 'vitest'

import type { DetectedFace } from '@/server/tools/restore/faces'
import type { RgbaImage } from '@/server/tools/restore/image'
import {
  blendAb,
  blendFaces,
  createTemporalSmoother,
  lumaSampleOf,
  sceneDistance,
} from '@/server/tools/restore/temporal'

function solid(width: number, height: number, value: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = value
    data[index * 4 + 1] = value
    data[index * 4 + 2] = value
    data[index * 4 + 3] = 255
  }

  return { width, height, data }
}

function face(x: number, y: number): DetectedFace {
  return {
    box: { x, y, width: 40, height: 40 },
    landmarks: [
      { x: x + 10, y: y + 10 },
      { x: x + 30, y: y + 10 },
      { x: x + 20, y: y + 30 },
    ],
  }
}

describe('scene cut detection', () => {
  it('reads a small luma grid of the frame', () => {
    const sample = lumaSampleOf(solid(32, 32, 128), 8)

    expect(sample).toHaveLength(64)
    expect(sample[0]).toBeCloseTo(128, 5)
  })

  it('reports the mean difference between two luma grids', () => {
    const black = lumaSampleOf(solid(16, 16, 0), 4)
    const white = lumaSampleOf(solid(16, 16, 255), 4)

    expect(sceneDistance(black, white)).toBeCloseTo(255, 5)
    expect(sceneDistance(black, black)).toBe(0)
  })

  it('marks a different frame as a cut and keeps similar frames on one scene', () => {
    const smoother = createTemporalSmoother()

    expect(smoother.sceneCutOf(solid(16, 16, 100))).toBe(false)
    expect(smoother.sceneCutOf(solid(16, 16, 104))).toBe(false)
    expect(smoother.sceneCutOf(solid(16, 16, 20))).toBe(true)
  })
})

describe('colorize ab smoothing', () => {
  it('moves halfway towards the newest plane with the three frame EMA', () => {
    const blended = blendAb({
      previous: new Float32Array([0, 10]),
      current: new Float32Array([20, 30]),
      alpha: 0.5,
    })

    expect(Array.from(blended)).toEqual([10, 20])
  })

  it('smooths over three frames and resets on a scene cut', () => {
    const smoother = createTemporalSmoother()

    smoother.sceneCutOf(solid(16, 16, 100))
    expect(Array.from(smoother.smoothAb(new Float32Array([0])))).toEqual([0])
    expect(Array.from(smoother.smoothAb(new Float32Array([100])))).toEqual([50])
    expect(Array.from(smoother.smoothAb(new Float32Array([100])))).toEqual([75])

    expect(smoother.sceneCutOf(solid(16, 16, 20))).toBe(true)
    expect(Array.from(smoother.smoothAb(new Float32Array([100])))).toEqual([100])
  })
})

describe('face landmark smoothing', () => {
  it('moves landmarks halfway towards the newest detection', () => {
    const blended = blendFaces({ previous: [face(0, 0)], current: [face(8, 0)], alpha: 0.5 })

    expect(blended[0]?.box.x).toBeCloseTo(4, 5)
    expect(blended[0]?.landmarks[0]?.x).toBeCloseTo(14, 5)
  })

  it('keeps an unmatched face as detected', () => {
    const blended = blendFaces({ previous: [face(0, 0)], current: [face(500, 500)], alpha: 0.5 })

    expect(blended[0]?.box.x).toBe(500)
  })

  it('resets the tracked faces on a scene cut', () => {
    const smoother = createTemporalSmoother()

    smoother.sceneCutOf(solid(16, 16, 100))
    smoother.smoothFaces([face(0, 0)])
    expect(smoother.smoothFaces([face(8, 0)])[0]?.box.x).toBeCloseTo(4, 5)

    smoother.sceneCutOf(solid(16, 16, 20))
    expect(smoother.smoothFaces([face(500, 0)])[0]?.box.x).toBe(500)
  })
})
