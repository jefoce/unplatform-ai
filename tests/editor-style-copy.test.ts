import { beforeEach, describe, expect, it, vi } from 'vitest'

import { NEUTRAL_GRADE } from '@/core/grade/grade'
import { useEditorStore } from '@/features/editor/editor-store'
import {
  copyClipGrade,
  copyClipStyle,
  pasteClipGrade,
  pasteClipStyle,
  shareStyle,
} from '@/features/editor/style-commands'
import { useGradeClipboard } from '@/features/tools/grade/grade-clipboard'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const GLOW = { id: 'glow' as const, amount: 40 }
const BLUR = { id: 'blur' as const, amount: 10 }
const STATS = { mean: [1, 1, 1], spread: [1, 1, 1] }

function line(setting: 'effect:glow' | 'effect:blur' | 'opacity') {
  return { setting, points: [{ frame: 0, value: 5 }] }
}

const SOURCE = clip({
  id: 'source',
  look: 'warm',
  effects: [GLOW],
  lines: [line('effect:glow'), line('opacity')],
})

const TARGET = clip({
  id: 'target',
  startFrame: 100,
  opacity: 60,
  effects: [BLUR],
  lines: [line('effect:blur')],
  gradeVersionId: 'graded',
  grade: { ...NEUTRAL_GRADE, warmth: 5 },
})

const OTHER = clip({ id: 'other', startFrame: 200 })
const TITLE = clip({ id: 'title', kind: 'title', startFrame: 300 })

function clipOf(id: string) {
  return useEditorStore.getState().project?.clips.find((entry) => {
    return entry.id === id
  })
}

beforeEach(() => {
  useEditorStore.getState().load(project([SOURCE, TARGET, OTHER, TITLE]))
  useEditorStore.setState({ selectedId: 'target', extraIds: [] })
})

describe('copy and paste of a look', () => {
  it('replaces the filter and effects together with their points, and nothing else', () => {
    copyClipStyle(SOURCE)
    pasteClipStyle()

    expect(clipOf('target')).toMatchObject({
      look: 'warm',
      effects: [GLOW],
      lines: [line('effect:glow')],
      opacity: 60,
      grade: { warmth: 5 },
      gradeVersionId: 'graded',
    })

    expect(clipOf('other')).toEqual(OTHER)
  })

  it('reaches every picked clip as one undo step, but no title', () => {
    useEditorStore.setState({ extraIds: ['other', 'title'] })
    copyClipStyle(SOURCE)
    pasteClipStyle()

    expect(clipOf('other')?.effects).toEqual([GLOW])
    expect(clipOf('title')).toEqual(TITLE)

    useEditorStore.getState().undo()
    expect(clipOf('target')).toEqual(TARGET)
    expect(clipOf('other')).toEqual(OTHER)
  })

  it('takes a grade from the Grade tool and measures its match on this clip', () => {
    const match = { amount: 50, reference: STATS, source: STATS }
    const stats = { mean: [2, 2, 2], spread: [2, 2, 2] }

    useGradeClipboard.getState().copy({ ...NEUTRAL_GRADE, contrast: 30, match })
    pasteClipGrade(stats)

    expect(clipOf('target')).toMatchObject({
      grade: { contrast: 30, match: { reference: STATS, source: stats } },
      gradeVersionId: null,
      effects: [BLUR],
    })
  })

  it('puts the grade of a clip where the Grade tool finds it', () => {
    copyClipGrade(TARGET)
    expect(useGradeClipboard.getState().grade).toMatchObject({ warmth: 5 })
  })

  it('brings the points along when all clips get the look', () => {
    useEditorStore.setState({ selectedId: 'source' })
    shareStyle('style')

    expect(clipOf('target')).toMatchObject({ effects: [GLOW], lines: [line('effect:glow')] })
    expect(clipOf('source')).toEqual(SOURCE)
  })
})
