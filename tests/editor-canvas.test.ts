import { map } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { CANVAS_SHAPES, CANVAS_SIZES, canvasShapeOf, safeCanvas } from '@/core/editor/canvas-sizes'
import { canSplit, splitClip } from '@/core/editor/clip-edits'
import { rgbOf, yuvOf } from '@/core/editor/colors'
import { addClip, removeClip, trimClip } from '@/core/editor/edits'
import { EDITOR_CLIPS_MAX } from '@/core/editor/limits'
import { previewPieces } from '@/core/editor/preview-pieces'
import { transitionFrames } from '@/core/editor/timeline-math'
import { EditorProjectSchema } from '@/core/editor/types'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

describe('canvas', () => {
  it('knows every shape by its size, and all sides are even', () => {
    for (const shape of CANVAS_SHAPES) {
      const { width, height } = CANVAS_SIZES[shape]
      const [across = 0, down = 0] = shape.split(':').map(Number)

      expect(canvasShapeOf({ width, height })).toBe(shape)
      expect(width * down).toBe(height * across)
      expect([width % 2, height % 2]).toEqual([0, 0])
    }

    expect(canvasShapeOf({ width: 1000, height: 334 })).toBeNull()
  })

  it('makes any size safe to encode', () => {
    expect(safeCanvas({ width: 1001, height: 501 })).toEqual({ width: 1002, height: 502 })
    expect(safeCanvas({ width: 8192, height: 4096 })).toEqual({ width: 4096, height: 2048 })
    expect(safeCanvas({ width: 3, height: 9999 })).toEqual({ width: 128, height: 4096 })
  })
})

describe('background and bars', () => {
  it('turns colors into video samples', () => {
    expect(rgbOf('#ff0080')).toEqual([1, 0, 128 / 255])
    expect(yuvOf('#000000')).toEqual({ y: 16, u: 128, v: 128 })
    expect(yuvOf('#ffffff')).toEqual({ y: 235, u: 128, v: 128 })
    expect(yuvOf('#ff0000')).toEqual({ y: 63, u: 102, v: 240 })
  })

  it('fills in the new fields of a project saved before they existed', () => {
    const { background: _, ...old } = project([clip({})])
    const parsed = EditorProjectSchema.parse(old)

    expect(parsed.background).toBe('#000000')
  })

  it('renders the preview again when the background or a bar changes', () => {
    const entry = project([clip({ fit: 'blur' })])

    const keys = [
      entry,
      { ...entry, background: '#ffffff' },
      project([clip({ fit: 'blur', barBlur: 10 })]),
      project([clip({ fit: 'color', barColor: '#ff0000' })]),
    ].map((version) => {
      return previewPieces(version, 'performance')[0]?.key
    })

    expect(new Set(keys).size).toBe(4)
  })
})

describe('edits around a transition', () => {
  // A runs from 0 to 48, B from 36 to 84. Frames 36 to 48 are the transition.
  const pair = project([clip({ id: 'a' }), clip({ id: 'b', startFrame: 36 })])
  const [first] = pair.clips

  it('does not split inside it', () => {
    const at = (frame: number) => {
      return first !== undefined && canSplit(pair, { clip: first, frame })
    }

    expect([at(0), at(20), at(36), at(40)]).toEqual([false, true, false, false])
    expect(splitClip({ project: pair, clipId: 'a', frame: 40, newId: 'c' })).toBe(pair)
  })

  it('does not trim a clip away under it', () => {
    const next = trimClip({ project: pair, clipId: 'a', edge: 'start', frame: 47 })

    expect(next.clips[0]?.startFrame).toBe(35)
  })

  it('leaves a hard cut when the clip between two transitions goes', () => {
    const three = project([...pair.clips, clip({ id: 'c', startFrame: 72 })])
    const next = removeClip(three, { clipId: 'b', isRipple: true })

    expect(map(next.clips, 'startFrame')).toEqual([0, 48])

    expect(
      next.clips.map((entry) => {
        return transitionFrames(next, entry)
      }),
    ).toEqual([0, 0])
  })
})

describe('a full project', () => {
  it('takes no clip more than the server would save', () => {
    let entry = project([])

    for (let index = 0; index < EDITOR_CLIPS_MAX + 3; index += 1) {
      entry = addClip(entry, clip({ id: `c${index}`, startFrame: index * 48 }))
    }

    expect(entry.clips).toHaveLength(EDITOR_CLIPS_MAX)
    expect(splitClip({ project: entry, clipId: 'c1', frame: 60, newId: 'x' })).toBe(entry)
  })
})
