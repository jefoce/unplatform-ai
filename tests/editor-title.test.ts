import { describe, expect, it } from 'vitest'

import { splitClip } from '@/core/editor/clip-edits'
import { trimClip } from '@/core/editor/edits'
import { cueText, editCue } from '@/core/editor/title-cues'
import { drawnClip, titlePlace } from '@/core/editor/title-layout'
import {
  type ClipTitle,
  ClipTitleSchema,
  NEW_TITLE,
  type TitleCue,
} from '@/core/editor/title-schema'
import { blockMotion, pieceMotion, titleStateAt } from '@/core/editor/title-state'
import { applyTitleStyle, TITLE_STYLES } from '@/core/editor/title-styles'
import { EditorProjectSchema } from '@/core/editor/types'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const FPS = 24

const CUES: TitleCue[] = [
  {
    frame: 0,
    endFrame: 12,
    words: [
      { text: 'Hello', frame: 0 },
      { text: 'you', frame: 6 },
    ],
  },
  { frame: 20, endFrame: 40, words: [{ text: 'again', frame: 20 }] },
]

function titled(title: Partial<ClipTitle>) {
  return clip({
    kind: 'title',
    title: { ...NEW_TITLE, ...title },
    box: { x: 0.2, y: 0.4, width: 0.6, height: 0.2 },
  })
}

describe('title state', () => {
  it('stays the same while nothing moves, so it is drawn once', () => {
    const still = titled({})

    expect(titleStateAt(still, { frame: 3, fps: FPS })).toEqual(
      titleStateAt(still, { frame: 40, fps: FPS }),
    )
  })

  it('comes in, rests and goes out', () => {
    const entry = titled({ moveIn: 'fade', moveOut: 'rise' })

    const shares = [0, 20, 47].map((frame) => {
      return titleStateAt(entry, { frame, fps: FPS })?.share ?? 0
    })

    expect(shares[0]).toBeLessThan(0.1)
    expect(shares[1]).toBe(1)
    expect(shares[2]).toBeLessThan(0.15)
  })

  it('repeats a loop with exactly the same pictures', () => {
    const entry = titled({ loop: 'pulse' })

    expect(titleStateAt(entry, { frame: 5, fps: FPS })).toEqual(
      titleStateAt(entry, { frame: 5 + FPS, fps: FPS }),
    )
  })

  it('shows letters one after the other', () => {
    const state = titleStateAt(titled({ moveIn: 'type' }), { frame: 6, fps: FPS })

    if (state === null) {
      throw new Error('no state')
    }

    expect(pieceMotion(state, { index: 0, count: 10 }).alpha).toBe(1)
    expect(pieceMotion(state, { index: 9, count: 10 }).alpha).toBe(0)
    expect(blockMotion(state).alpha).toBe(1)
  })
})

describe('captions', () => {
  const entry = titled({ cues: CUES, wordStyle: 'color' })

  it('follows the spoken word and is empty between two captions', () => {
    expect(titleStateAt(entry, { frame: 7, fps: FPS })).toMatchObject({
      words: ['Hello', 'you'],
      activeWord: 1,
    })

    expect(titleStateAt(entry, { frame: 15, fps: FPS })).toBeNull()
  })

  it('stays with the speech after a trim and a split', () => {
    const base = project([entry])
    const [late] = trimClip({ project: base, clipId: 'one', edge: 'start', frame: 4 }).clips
    const [, right] = splitClip({ project: base, clipId: 'one', frame: 18, newId: 'r' }).clips

    expect(late?.title?.cues[1]?.frame).toBe(16)
    expect(right?.title?.cues[1]?.words[0]?.frame).toBe(2)
  })

  it('keeps word times for a small fix and shares the time for a new sentence', () => {
    const title = entry.title ?? NEW_TITLE
    const fixed = editCue(title, { index: 0, text: 'Hallo you' }).cues[0]
    const longer = editCue(title, { index: 0, text: 'one two three' }).cues[0]

    expect(fixed?.words[1]?.frame).toBe(6)
    expect(longer?.words[2]?.frame).toBe(8)
    expect(longer && cueText(longer)).toBe('one two three')
    expect(editCue(title, { index: 0, text: ' ' }).cues).toHaveLength(1)
  })
})

describe('title layout', () => {
  it('draws around the box and keeps its middle', () => {
    const entry = titled({ shadow: 100, shadowDistance: 100 })
    const drawn = drawnClip(project([entry]), entry)

    expect(drawn.box.width).toBeGreaterThan(entry.box.width)
    expect(drawn.box.x + drawn.box.width / 2).toBeCloseTo(0.5)
    expect(drawn.box.y + drawn.box.height / 2).toBeCloseTo(0.5)
  })

  it('leaves room for the strongest moment of a moving shadow', () => {
    const calm = titled({ shadow: 100, shadowDistance: 0 })

    const lines = [{ setting: 'title:shadowDistance' as const, points: [{ frame: 9, value: 100 }] }]

    const moving = { ...calm, lines }

    expect(titlePlace(project([moving]), moving).bleed).toBeGreaterThan(
      titlePlace(project([calm]), calm).bleed,
    )
  })

  it('gives every style a title the server accepts', () => {
    for (const style of TITLE_STYLES) {
      const title = applyTitleStyle({ ...NEW_TITLE, text: 'Mine', cues: CUES }, style)

      expect(ClipTitleSchema.parse(title)).toEqual(title)
      expect(title).toMatchObject({ text: 'Mine', cues: CUES })
    }
  })

  it('opens titles saved before styles existed', () => {
    const old = project([])

    const saved = {
      ...old,
      clips: [
        {
          id: 't',
          trackId: 'V1',
          kind: 'title',
          startFrame: 0,
          durationFrames: 9,
          sourceInSec: 0,
          title: { text: 'Old', color: '#ffffff', isBold: true },
        },
      ],
    }

    expect(EditorProjectSchema.parse(saved).clips[0]?.title?.font).toBe('sans')
  })
})
