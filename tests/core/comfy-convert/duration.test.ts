import { describe, expect, it } from 'vitest'

import { roundFrames } from '@/core/comfy-convert/plan-duration'

import { convert, feeder, workflow } from './builder'

interface Clip {
  field: 'duration' | 'length'
  type: 'FLOAT' | 'INT'
  options: object
  saved: number | null
  fps?: number
}

/** One service that makes a video, with one box for its length. */
function clip({ field, type, options, saved, fps = 24 }: Clip) {
  const value = workflow({
    nodes: [
      { id: 1, type: 'ClipMaker', outputs: ['IMAGE'], widgets: ['a cat', saved] },
      { id: 2, type: 'VHS_VideoCombine', widgets: { frame_rate: fps } },
    ],
    wires: [[1, 0, 2, 'images', 'IMAGE']],
  })

  const required = { prompt: ['STRING', {}], [field]: [type, options] }

  const result = convert(value, {
    objectInfo: { ClipMaker: { input: { required }, output: ['IMAGE'] } },
  })

  const widgets = result.workflow.nodes.find((node) => {
    return node.type === 'UPAISettings'
  })?.widgets_values as number[]

  const [min, max, start, step] = widgets.slice(6, 10)
  const [rate, mod, add] = widgets.slice(10, 13) as [number, number, number]

  return {
    range: { min, max, start, step },
    rule: { fps: rate, mod, add },
    isDriven: feeder(result, 1, field) !== undefined,
    notes: result.models[0]?.notes.join(' ') ?? '',
  }
}

describe('lengths the app offers', () => {
  it('keeps the saved length when the node accepts no whole second', () => {
    const options = { min: 2.1, max: 2.4 }
    const result = clip({ field: 'duration', type: 'FLOAT', options, saved: 2.25 })

    expect(result.isDriven).toBe(false)
    expect(result.range).toEqual({ min: 2, max: 2, start: 2, step: 1 })
    expect(result.notes).toContain('stays as saved, about 2.25 seconds')
  })

  it('never asks for more frames than the node accepts', () => {
    const options = { default: 81, min: 1, max: 81, step: 4 }
    const { range, rule, notes } = clip({ field: 'length', type: 'INT', options, saved: 81 })

    expect(range).toEqual({ min: 1, max: 3, start: 3, step: 1 })
    expect(roundFrames(range.max ?? 0, rule)).toBe(73)
    expect(notes).toContain('starts at 3')
  })

  it('gives back the saved frame count when a whole second does', () => {
    const options = { default: 81, min: 1, max: 81, step: 4 }
    const { range, rule } = clip({ field: 'length', type: 'INT', options, saved: 81, fps: 16 })

    expect(range).toEqual({ min: 1, max: 5, start: 5, step: 1 })
    expect(roundFrames(range.start ?? 0, rule)).toBe(81)
  })

  it.each([
    [{ min: 4, max: 8 }, 6, { min: 4, max: 8, start: 6, step: 1 }],
    [{ min: 5, max: 10, step: 5 }, 10, { min: 5, max: 10, start: 10, step: 5 }],
    [{}, 14, { min: 1, max: 14, start: 14, step: 1 }],
  ])('follows a node that accepts %j', (options, saved, range) => {
    const result = clip({ field: 'duration', type: 'INT', options, saved })

    expect(result.range).toEqual(range)
    expect(result.isDriven).toBe(true)
  })

  it.each([
    [{ min: 0.5, max: 4.5, step: 0.5 }, 2.5, { min: 1, max: 4, start: 2, step: 1 }],
    [{ min: 0, max: 6, step: 1.5 }, 3, { min: 3, max: 6, start: 3, step: 3 }],
    [{ min: 0.1, max: 6, step: 0.1 }, 2, { min: 1, max: 6, start: 2, step: 1 }],
    [{ min: 0.1, max: 6, step: 0.5 }, 2, { min: 1, max: 6, start: 2, step: 1 }],
  ])('uses the whole seconds on the steps of a node that accepts %j', (options, saved, range) => {
    expect(clip({ field: 'duration', type: 'FLOAT', options, saved }).range).toEqual(range)
  })

  it.each([0, -1, null])('leaves an automatic or unknown length alone: %j', (saved) => {
    const options = { min: -1, max: 4 }
    const result = clip({ field: 'duration', type: 'FLOAT', options, saved })

    expect(result.isDriven).toBe(false)
    expect(result.notes).toContain('stays as saved')
  })

  it('says so whenever the starting length changes', () => {
    const seconds = clip({ field: 'duration', type: 'FLOAT', options: {}, saved: 3.125 })
    const frames = clip({ field: 'length', type: 'INT', options: { step: 4 }, saved: 81, fps: 16 })

    expect(seconds.notes).toContain('starts at 3')
    expect(frames.notes).not.toContain('starts at')
  })

  it('does not touch a value the node would already refuse', () => {
    const result = clip({ field: 'duration', type: 'INT', options: { min: 4, max: 8 }, saved: 12 })

    expect(result.isDriven).toBe(false)
  })
})

describe('roundFrames', () => {
  // The pack tests the same rows in test_nodes_math.py, so the two can never drift apart.
  it.each([
    [3.375, 24, 4, 1, 81],
    [3.5, 24, 4, 1, 85],
    [5, 16, 4, 1, 81],
    [5, 24, 8, 1, 121],
    [5, 24, 17, 5, 124],
    [10, 29.97, 1, 0, 300],
    [0.1, 8, 8, 1, 1],
    [0, 24, 4, 1, 1],
  ])('turns %d s at %d fps into frames of %d n + %d', (seconds, fps, mod, add, frames) => {
    expect(roundFrames(seconds, { fps, mod, add })).toBe(frames)
  })
})
