import { map, range } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { setClipSpeed, splitClip } from '@/core/editor/clip-edits'
import { movePointsAt } from '@/core/editor/clip-points'
import { trimClip } from '@/core/editor/edits'
import {
  applyMotionPreset,
  changePose,
  motionAt,
  motionText,
  setMotionPoint,
} from '@/core/editor/motion'
import { clipPicture } from '@/core/editor/picture'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const MOVING = clip({
  motion: [
    { frame: 0, x: 0, y: 0, zoom: 1, turn: 0 },
    { frame: 24, x: 0.2, y: -0.1, zoom: 2, turn: 90 },
    { frame: 40, x: 0, y: 0, zoom: 1, turn: 0 },
  ],
})

/** Runs an ffmpeg expression with its own names for the functions. */
function evaluate(text: string, time: number): number {
  const script = text.replaceAll('if(', 'pick(')
  const stored: number[] = []

  const run = new Function('t', 'pick', 'lt', 'clip', 'st', 'ld', `return ${script}`) as (
    ...args: unknown[]
  ) => number

  return run(
    time,
    (isTrue: boolean, yes: number, no: number) => {
      return isTrue ? yes : no
    },
    (a: number, b: number) => {
      return a < b
    },
    (value: number, low: number, high: number) => {
      return Math.min(Math.max(value, low), high)
    },
    (place: number, value: number) => {
      stored[place] = value

      return value
    },
    (place: number) => {
      return stored[place]
    },
  )
}

describe('movement', () => {
  it('glides between points and rests outside of them', () => {
    expect(motionAt(MOVING, 12)).toMatchObject({ zoom: 1.5, turn: 45 })
    expect(motionAt(MOVING, 24)).toMatchObject({ x: 0.2, zoom: 2 })
    expect(motionAt(MOVING, 47)).toMatchObject({ x: 0, zoom: 1 })
    expect(motionAt(clip({}), 5)).toEqual({ x: 0, y: 0, zoom: 1, turn: 0 })
  })

  it('writes the same movement for ffmpeg', () => {
    for (const key of ['x', 'y', 'zoom', 'turn'] as const) {
      const text = motionText({ clip: MOVING, fps: 24, key, time: 't' })

      for (const frame of range(48)) {
        expect(evaluate(text, frame / 24)).toBeCloseTo(motionAt(MOVING, frame)[key], 3)
      }
    }
  })

  it('stays the same through split, trim and speed', () => {
    const entry = project([MOVING])

    const poseOf = (frame: number) => {
      return clipPicture(entry, { clip: MOVING, frame })
    }

    const [, right] = splitClip({ project: entry, clipId: 'one', frame: 10, newId: 'r' }).clips
    const [late] = trimClip({ project: entry, clipId: 'one', edge: 'start', frame: 15 }).clips
    const [fast] = setClipSpeed(entry, { clipId: 'one', speed: 2 }).clips

    expect(right && motionAt(right, 6)).toMatchObject({ zoom: motionAt(MOVING, 16).zoom })
    expect(late && motionAt(late, 3).turn).toBeCloseTo(motionAt(MOVING, 18).turn)
    expect(fast && motionAt(fast, 12).zoom).toBe(2)
    expect(poseOf(24)).toMatchObject({ scale: 2, centerX: 0.7 })
  })

  it('changes one pose without points, and adds a point with them', () => {
    const still = changePose(clip({}), { frame: 20, change: { turn: 30 } })
    const again = changePose(still, { frame: 5, change: { turn: 40 } })
    const moved = changePose(MOVING, { frame: 30, change: { zoom: 9 } })

    expect(again.motion).toEqual([{ frame: 0, x: 0, y: 0, zoom: 1, turn: 40 }])
    expect(map(moved.motion, 'frame')).toEqual([0, 24, 30, 40])
    expect(moved.motion[2]?.zoom).toBe(4)
  })

  it('keeps the order of points and never grows past its limit', () => {
    let entry = applyMotionPreset(clip({ durationFrames: 100 }), 'pan-left')

    expect(map(entry.motion, 'frame')).toEqual([0, 99])
    expect(movePointsAt(MOVING, { frame: 24, toFrame: 80 }).motion[1]?.frame).toBe(39)

    for (const frame of range(1, 60)) {
      entry = setMotionPoint(entry, { frame, x: 0, y: 0, zoom: 1, turn: 0 })
    }

    expect(entry.motion).toHaveLength(24)
  })
})
