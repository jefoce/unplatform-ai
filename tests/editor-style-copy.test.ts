import { beforeEach, describe, expect, it, vi } from 'vitest'

import { replaceClip } from '@/core/editor/edits'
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

import { deferred } from './helpers/deferred'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const mocks = vi.hoisted(() => {
  return { measure: vi.fn() }
})

vi.mock('@/features/editor/picture-stats', () => {
  return { measureSource: mocks.measure }
})

const GLOW = { id: 'glow' as const, amount: 40 }
const BLUR = { id: 'blur' as const, amount: 10 }
const STATS = { mean: [1, 1, 1], spread: [1, 1, 1] }

const MATCHED = {
  ...NEUTRAL_GRADE,
  contrast: 30,
  match: { amount: 50, reference: STATS, source: STATS },
}

/** Other numbers for every source. */
function statsOf(ref: string) {
  const value = ref.length + ref.charCodeAt(ref.length - 1)

  return { mean: [value, 0, 0], spread: [1, 1, 1] }
}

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

const OTHER = clip({ id: 'other', startFrame: 200, sourceRef: 'uploads/b' })
const TITLE = clip({ id: 'title', kind: 'title', startFrame: 300 })

function clipOf(id: string) {
  return useEditorStore.getState().project?.clips.find((entry) => {
    return entry.id === id
  })
}

function adjustTarget(warmth: number): void {
  useEditorStore.getState().edit((entry) => {
    const clips = entry.clips.map((item) => {
      if (item.id !== 'target') {
        return item
      }

      return { ...item, grade: { ...NEUTRAL_GRADE, warmth } }
    })

    return { ...entry, clips }
  })
}

beforeEach(() => {
  mocks.measure.mockReset().mockImplementation(async (ref: string) => {
    return statsOf(ref)
  })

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

describe('a grade with a match', () => {
  it('measures a match on the picture of every clip it reaches, as one undo step', async () => {
    useEditorStore.setState({ extraIds: ['other', 'title'] })
    useGradeClipboard.getState().copy(MATCHED)
    await pasteClipGrade()

    expect(clipOf('target')).toMatchObject({
      grade: { contrast: 30, match: { reference: STATS, source: statsOf('uploads/a') } },
      gradeVersionId: null,
      effects: [BLUR],
    })

    expect(clipOf('other')?.grade?.match?.source).toEqual(statsOf('uploads/b'))
    expect(clipOf('title')).toEqual(TITLE)

    useEditorStore.getState().undo()
    expect(clipOf('target')).toEqual(TARGET)
    expect(clipOf('other')).toEqual(OTHER)
  })

  it('stays with the clips that were picked, and never reaches a reopened project', async () => {
    const answer = deferred<typeof STATS>()

    mocks.measure.mockReturnValue(answer.promise)
    useGradeClipboard.getState().copy(MATCHED)

    const paste = pasteClipGrade()

    useEditorStore.setState({ selectedId: 'other' })
    answer.resolve(STATS)
    await paste
    expect(clipOf('target')?.grade?.contrast).toBe(30)
    expect(clipOf('other')).toEqual(OTHER)

    const late = deferred<typeof STATS>()
    const opened = project([OTHER])

    mocks.measure.mockReturnValue(late.promise)
    useEditorStore.setState({ selectedId: 'other' })

    const second = pasteClipGrade()

    useEditorStore.getState().load({ ...opened, id: 'next' })
    useEditorStore.getState().load(opened)
    late.resolve(STATS)
    await second
    expect(clipOf('other')).toEqual(OTHER)
  })

  it('changes nothing when a picture can not be measured', async () => {
    mocks.measure.mockRejectedValue(new Error('gone'))
    useGradeClipboard.getState().copy(MATCHED)

    await expect(pasteClipGrade()).rejects.toThrow('gone')
    expect(clipOf('target')).toEqual(TARGET)
  })

  it('measures again when all clips get a matched grade', async () => {
    useEditorStore.getState().load(project([{ ...SOURCE, grade: MATCHED }, OTHER]))
    useEditorStore.setState({ selectedId: 'source' })
    shareStyle('grade')

    await vi.waitFor(() => {
      expect(clipOf('other')?.grade?.match?.source).toEqual(statsOf('uploads/b'))
    })
  })
})

describe('a match that is still measured', () => {
  it('does not overwrite an adjustment made while it measures', async () => {
    const answer = deferred<typeof STATS>()

    mocks.measure.mockReturnValue(answer.promise)
    useGradeClipboard.getState().copy(MATCHED)

    const paste = pasteClipGrade()

    adjustTarget(60)
    answer.resolve(STATS)
    await paste
    expect(clipOf('target')?.grade).toMatchObject({ warmth: 60, match: null })
  })

  it('lets two clips wait for their own grade', async () => {
    const answers = [deferred<typeof STATS>(), deferred<typeof STATS>()]

    mocks.measure.mockReturnValueOnce(answers[0]?.promise).mockReturnValueOnce(answers[1]?.promise)

    useGradeClipboard.getState().copy(MATCHED)

    const first = pasteClipGrade()

    useEditorStore.setState({ selectedId: 'other' })

    const second = pasteClipGrade()

    answers[1]?.resolve(STATS)
    await second
    answers[0]?.resolve(STATS)
    await first

    expect(clipOf('target')?.grade?.contrast).toBe(30)
    expect(clipOf('other')?.grade?.contrast).toBe(30)
  })

  it('leaves a clip alone that shows another measured picture by now', async () => {
    const answer = deferred<typeof STATS>()

    mocks.measure.mockReturnValue(answer.promise)
    useEditorStore.setState({ extraIds: ['other'] })
    useGradeClipboard.getState().copy(MATCHED)

    const paste = pasteClipGrade()

    useEditorStore.getState().edit((entry) => {
      return replaceClip(entry, { ...TARGET, sourceRef: OTHER.sourceRef })
    })

    answer.resolve(STATS)
    await paste

    expect(clipOf('target')?.grade).toMatchObject({ warmth: 5, contrast: 0 })
    expect(clipOf('other')?.grade?.contrast).toBe(30)
  })
})
