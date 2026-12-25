import { range } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { glide } from '@/core/editor/easing'
import { buildExportPlan, type ExportSource } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import { movementBlur } from '@/core/editor/movement-blur'
import { clipPicture } from '@/core/editor/picture'
import { setTransition } from '@/core/editor/transition-edits'
import { valueAt } from '@/core/editor/value-line'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const LINE = [
  { frame: 0, value: 0 },
  { frame: 20, value: 10 },
  { frame: 60, value: 14 },
  { frame: 80, value: 40 },
]

function speedAt(frame: number): number {
  return ((valueAt(LINE, frame + 0.01) ?? 0) - (valueAt(LINE, frame - 0.01) ?? 0)) / 0.02
}

describe('a line of points', () => {
  it('starts and stops without a jerk', () => {
    expect(speedAt(0.01)).toBeLessThan(0.001)
    expect(speedAt(79.99)).toBeLessThan(0.001)
  })

  it('runs through the points in between without a stop or a jump in speed', () => {
    for (const frame of [20, 60]) {
      expect(speedAt(frame)).toBeGreaterThan(0.1)
      expect(speedAt(frame - 0.05)).toBeCloseTo(speedAt(frame + 0.05), 2)
    }
  })

  it('never swings past its points', () => {
    const values = range(0, 80, 0.5).map((frame) => {
      return valueAt(LINE, frame) ?? 0
    })

    for (const [index, value] of values.slice(1).entries()) {
      expect(value).toBeGreaterThanOrEqual((values[index] ?? 0) - 1e-9)
    }

    expect(valueAt(LINE, 20)).toBe(10)
    expect(valueAt(LINE, 60)).toBe(14)
  })
})

const SOURCE: ExportSource = {
  path: '/a.mp4',
  hasAudio: false,
  isMono: false,
  size: { width: 1920, height: 1080 },
  matrix: 'bt709',
  hasAlpha: false,
}

/** Two clips with a slide of one second between them. */
function sliding(motionBlur: number) {
  const pair = project([
    clip({ id: 'a', motionBlur }),
    clip({ id: 'b', startFrame: 48, sourceInSec: 5, motionBlur }),
  ])

  return setTransition({ project: pair, clipId: 'b', kind: 'push-left', frames: 24 })
}

describe('motion blur', () => {
  it('follows the speed: sharp at both ends, soft in the middle', () => {
    const entry = sliding(50)
    const [, second = clip({})] = entry.clips

    const blurs = [0, 12, 24].map((frame) => {
      return movementBlur(entry, { clip: second, frame }).blurX
    })

    expect(glide(0.5)).toBe(0.5)
    expect(blurs[0]).toBeLessThan(0.002)
    expect(blurs[1]).toBeGreaterThan(0.01)
    expect(blurs[2]).toBeLessThan(0.002)
    expect(movementBlur(entry, { clip: second, frame: 12 }).blurY).toBe(0)
  })

  it('is off at zero and for a clip that rests', () => {
    const still = clip({ motionBlur: 100 })
    const [, second = clip({})] = sliding(0).clips

    expect(movementBlur(sliding(0), { clip: second, frame: 12 })).toEqual({ blurX: 0, blurY: 0 })
    expect(movementBlur(project([still]), { clip: still, frame: 12 }).blurX).toBe(0)
  })

  it('writes the blur of every frame for the export, the same as in the preview', () => {
    const entry = sliding(50)
    const [, second = clip({})] = entry.clips

    const plan = buildExportPlan({
      project: entry,
      settings: DEFAULT_EXPORT,
      sources: { a: SOURCE, b: SOURCE },
      cubes: {},
      grades: {},
      masks: {},
      outPath: '/out.mp4',
      dir: '/tmp',
    })

    const commands = plan.files.map((file) => {
      return file.text
    })

    const sigma = (clipPicture(entry, { clip: second, frame: 12 }).blurX * 1080).toFixed(3)

    expect(commands).toHaveLength(2)
    expect(commands[1]).toContain(`gblur@live1 sigma '${sigma.slice(0, 5)}`)
    expect(plan.args.join(' ')).toContain("enable='between(t,")
  })
})
