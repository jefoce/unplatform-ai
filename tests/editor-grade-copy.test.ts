import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { GradedVersion } from '@/core/editor/api'
import { gradeCorners } from '@/core/editor/grade-corners'
import { gradeMarks } from '@/core/editor/grade-marks'
import { swapSource } from '@/core/editor/source-edits'
import { EditorProjectSchema } from '@/core/editor/types'
import { engineGradeOf, type Grade, NEUTRAL_GRADE } from '@/core/grade/grade'
import { useEditorStore } from '@/features/editor/editor-store'
import { addUpload } from '@/features/editor/new-items'
import { showVersion } from '@/features/editor/show-version'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const mocks = vi.hoisted(() => {
  return { source: vi.fn(), link: vi.fn(), info: vi.fn() }
})

vi.mock('@/lib/api/editor', () => {
  return { fetchEditorSource: mocks.source }
})

vi.mock('@/lib/api/uploads', () => {
  return { linkGenerationFile: mocks.link }
})

vi.mock('sonner', () => {
  return { toast: { info: mocks.info, error: vi.fn() } }
})

const WARM = { ...NEUTRAL_GRADE, warmth: 28 }
const COOL = { ...NEUTRAL_GRADE, warmth: -26 }
const GRADES: Partial<Record<string, Grade>> = { graded: WARM, cooled: COOL }

/** An item with a plain version and two graded ones made from it. */
function infoOf(ref: string) {
  const versionId = ref.replace('uploads/', '')
  const grade = GRADES[versionId]
  let graded: GradedVersion | null = null

  if (grade) {
    graded = { parentId: 'plain', grade }
  }

  return {
    hasAudio: true,
    durationSec: 4,
    width: 1920,
    height: 1080,
    peaks: [],
    output: { recordKind: 'video', recordId: 'item', versionId, graded },
  }
}

const UPLOAD = { id: 'graded', kind: 'video', originalName: 'Beach' } as Parameters<
  typeof addUpload
>[0]

function firstClip() {
  const [first] = useEditorStore.getState().project?.clips ?? []

  if (!first) {
    throw new Error('No clip')
  }

  return first
}

function gradeClip(warmth: number): void {
  useEditorStore.getState().edit((entry) => {
    const clips = entry.clips.map((item) => {
      return { ...item, grade: { ...WARM, warmth }, gradeVersionId: null }
    })

    return { ...entry, clips }
  })
}

beforeEach(() => {
  vi.clearAllMocks()

  mocks.source.mockImplementation(async (ref: string) => {
    return infoOf(ref)
  })

  mocks.link.mockImplementation(async ({ versionId }: { versionId: string }) => {
    return { id: versionId }
  })

  useEditorStore.getState().load(project([]))
})

describe('a graded version on the timeline', () => {
  it('comes as the picture before the grade, with its settings', async () => {
    await addUpload(UPLOAD)

    expect(firstClip()).toMatchObject({
      label: 'Beach',
      sourceRef: 'uploads/plain',
      grade: { warmth: 28 },
      gradeVersionId: 'graded',
    })
  })

  it('stays the finished picture when the one before the grade is gone', async () => {
    mocks.link.mockRejectedValue(new Error('gone'))
    await addUpload(UPLOAD)

    expect(firstClip()).toMatchObject({ sourceRef: 'uploads/graded', grade: null })
  })

  it('takes the settings of another version until the person changes them', async () => {
    await addUpload(UPLOAD)
    await showVersion(firstClip(), 'cooled')
    expect(firstClip()).toMatchObject({ grade: { warmth: -26 }, gradeVersionId: 'cooled' })

    await showVersion(firstClip(), 'plain')
    expect(firstClip()).toMatchObject({ grade: null, gradeVersionId: null })
  })

  it('keeps changed settings, whatever version is picked', async () => {
    await addUpload(UPLOAD)
    gradeClip(5)
    await showVersion(firstClip(), 'cooled')

    expect(firstClip()).toMatchObject({ sourceRef: 'uploads/plain', grade: { warmth: 5 } })
    expect(mocks.info).toHaveBeenCalled()
  })

  it('keeps its settings as its own after a tool changed the file', () => {
    const graded = clip({ grade: WARM, gradeVersionId: 'graded' })

    const next = swapSource({
      project: project([graded]),
      clipId: graded.id,
      fromRef: graded.sourceRef,
      toRef: 'uploads/upscaled',
      info: { ...infoOf('uploads/upscaled'), output: null },
    })

    expect(next.clips[0]).toMatchObject({ grade: { warmth: 28 }, gradeVersionId: null })
  })

  it('opens projects from before', () => {
    const { gradeVersionId, ...old } = clip({})
    const stored = EditorProjectSchema.parse({ ...project([]), clips: [old] })

    expect(gradeVersionId).toBeNull()
    expect(stored.clips[0]?.gradeVersionId).toBeNull()
  })
})

describe('film and lens of a grade', () => {
  it('are weaker than the effects with the same number', () => {
    const grade = { ...NEUTRAL_GRADE, halation: 50, soften: 100, strength: 50 }

    const amounts = Object.fromEntries(
      gradeMarks(engineGradeOf(grade), { width: 1920, height: 1080 }).map(({ id, amount }) => {
        return [id, amount]
      }),
    )

    expect(amounts.halation).toBeCloseTo(5, 5)
    expect(amounts.blur).toBeCloseTo(4.9, 1)
  })

  it('darken or brighten the corners', () => {
    expect(gradeCorners({ ...NEUTRAL_GRADE, vignette: 100, strength: 50 })).toBeCloseTo(0.375, 5)
    expect(gradeCorners({ ...NEUTRAL_GRADE, vignette: -50 })).toBeCloseTo(-0.3, 5)
    expect(gradeCorners({ ...NEUTRAL_GRADE, vignette: 50, off: ['lens'] })).toBe(0)
    expect(gradeCorners(null)).toBe(0)
  })
})
