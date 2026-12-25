import { describe, expect, it } from 'vitest'

import { duplicateClip, setClipSpeed, splitClip } from '@/core/editor/clip-edits'
import { addClip, moveClip, removeClip, trimClip } from '@/core/editor/edits'
import { snapEdges, snapTargets } from '@/core/editor/snapping'
import { clipEndFrame, findClip, transitionFrames } from '@/core/editor/timeline-math'
import { removeTransition, setTransition, touchingPrevious } from '@/core/editor/transition-edits'
import type { EditorProject } from '@/core/editor/types'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'
import { required } from './helpers/required'

function get(from: EditorProject, id: string) {
  return required(findClip(from, id), id)
}

const PAIR = project([
  clip({ id: 'a', sourceInSec: 5 }),
  clip({ id: 'b', startFrame: 48, sourceInSec: 5 }),
])

describe('moving and adding', () => {
  it('never puts a clip on top of another one', () => {
    const moved = moveClip({ project: PAIR, clipId: 'b', trackId: 'V1', startFrame: 20 })

    expect(get(moved, 'b').startFrame).toBe(48)
  })

  it('uses a gap when the clip fits into it', () => {
    const gap = project([
      clip({ id: 'a' }),
      clip({ id: 'b', startFrame: 200 }),
      clip({ id: 'c', trackId: 'V2' }),
    ])

    const moved = moveClip({ project: gap, clipId: 'c', trackId: 'V1', startFrame: 60 })

    expect(get(moved, 'c')).toMatchObject({ trackId: 'V1', startFrame: 60 })
  })

  it('keeps sound off video tracks', () => {
    const sound = project([clip({ id: 's', kind: 'audio', trackId: 'A1' })])
    const moved = moveClip({ project: sound, clipId: 's', trackId: 'V1', startFrame: 10 })

    expect(get(moved, 's').trackId).toBe('A1')
  })

  it('adds and duplicates behind what is there', () => {
    const added = addClip(PAIR, clip({ id: 'c', startFrame: 10 }))
    const copied = duplicateClip(PAIR, { clipId: 'a', newId: 'a2' })

    expect(get(added, 'c').startFrame).toBe(96)
    expect(get(copied, 'a2').startFrame).toBe(96)
  })

  it('closes the hole only with ripple', () => {
    const plain = removeClip(PAIR, { clipId: 'a', isRipple: false })
    const ripple = removeClip(PAIR, { clipId: 'a', isRipple: true })

    expect(get(plain, 'b').startFrame).toBe(48)
    expect(get(ripple, 'b').startFrame).toBe(0)
  })
})

describe('trim and split', () => {
  it('moves the source start with the left edge', () => {
    const trimmed = trimClip({ project: PAIR, clipId: 'a', edge: 'start', frame: 24 })

    expect(get(trimmed, 'a')).toMatchObject({ startFrame: 24, durationFrames: 24, sourceInSec: 6 })
  })

  it('stops at the end of the source and at the next clip', () => {
    const short = project([clip({ id: 'a', sourceDurationSec: 3 })])

    expect(
      clipEndFrame(get(trimClip({ project: short, clipId: 'a', edge: 'end', frame: 999 }), 'a')),
    ).toBe(72)

    expect(
      clipEndFrame(get(trimClip({ project: PAIR, clipId: 'a', edge: 'end', frame: 999 }), 'a')),
    ).toBe(48)
  })

  it('splits without a jump in picture or volume', () => {
    const line = [
      { frame: 0, gain: 0 },
      { frame: 48, gain: 1 },
    ]

    const cut = splitClip({
      project: project([clip({ id: 'a', sourceInSec: 2, volumePoints: line, fadeOutFrames: 6 })]),
      clipId: 'a',
      frame: 24,
      newId: 'b',
    })

    expect(get(cut, 'a')).toMatchObject({ durationFrames: 24, fadeOutFrames: 0 })
    expect(get(cut, 'a').volumePoints.at(-1)).toEqual({ frame: 24, gain: 0.5 })
    expect(get(cut, 'b')).toMatchObject({ startFrame: 24, sourceInSec: 3, fadeOutFrames: 6 })
    expect(get(cut, 'b').volumePoints[0]).toEqual({ frame: 0, gain: 0.5 })
  })

  it('makes a faster clip shorter and pulls the next one along', () => {
    const fast = setClipSpeed(PAIR, { clipId: 'a', speed: 2 })

    expect(get(fast, 'a').durationFrames).toBe(24)
    expect(get(fast, 'b').startFrame).toBe(24)
  })
})

describe('transitions', () => {
  it('uses spare source first, so the timeline keeps its length', () => {
    const next = setTransition({ project: PAIR, clipId: 'b', kind: 'zoom', frames: 12 })
    const second = get(next, 'b')

    expect(transitionFrames(next, second)).toBe(12)
    expect(second).toMatchObject({ transition: 'zoom', startFrame: 36, sourceInSec: 4.5 })
    expect(clipEndFrame(second)).toBe(96)
  })

  it('moves the later clip when there is no spare source', () => {
    const tight = project([
      clip({ id: 'a', sourceDurationSec: 2 }),
      clip({ id: 'b', startFrame: 48, sourceDurationSec: 2 }),
    ])

    const next = setTransition({ project: tight, clipId: 'b', kind: 'dissolve', frames: 12 })

    expect(transitionFrames(next, get(next, 'b'))).toBe(12)
    expect(clipEndFrame(get(next, 'b'))).toBe(84)
  })

  it('goes back to a hard cut', () => {
    const next = setTransition({ project: PAIR, clipId: 'b', kind: 'dissolve', frames: 12 })

    expect(get(removeTransition(next, 'b'), 'b')).toMatchObject({ startFrame: 48, sourceInSec: 5 })
  })

  it('needs a neighbor', () => {
    const apart = project([clip({ id: 'a' }), clip({ id: 'b', startFrame: 60 })])

    expect(touchingPrevious(apart, 'b')).toBeNull()
    expect(setTransition({ project: apart, clipId: 'b', kind: 'dip', frames: 12 })).toBe(apart)
  })
})

describe('snapping', () => {
  it('takes the closest edge inside the tolerance', () => {
    const targets = snapTargets({ project: PAIR, exceptIds: ['b'], playheadFrame: 70 })

    expect(snapEdges({ edges: [45, 93], targets, tolerance: 4 })).toEqual({ offset: 3, guide: 48 })

    expect(snapEdges({ edges: [30, 60], targets, tolerance: 4 })).toEqual({
      offset: 0,
      guide: null,
    })
  })
})
