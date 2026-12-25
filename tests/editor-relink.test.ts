import { describe, expect, it } from 'vitest'

import { relinkSource, type SourceGrade } from '@/core/editor/source-edits'
import type { EditorClipKind } from '@/core/editor/types'
import { NEUTRAL_GRADE } from '@/core/grade/grade'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const PLAIN: SourceGrade = { grade: null, gradeVersionId: null, isFinished: false }
const WARM = { ...NEUTRAL_GRADE, warmth: 28 }
const COOL = { ...NEUTRAL_GRADE, warmth: -26 }

interface NewFile {
  kind?: EditorClipKind
  durationSec?: number
  grade?: SourceGrade
}

function relinked(clips: Parameters<typeof project>[0], file: NewFile = {}) {
  const { kind = 'video', durationSec = 60, grade = PLAIN } = file

  return relinkSource({
    project: project(clips),
    fromRef: 'uploads/a',
    toRef: 'uploads/new',
    label: 'new.mp4',
    kind,
    grade,
    info: { hasAudio: true, durationSec, width: 1280, height: 720, peaks: [], output: null },
  })
}

describe('relinking a missing file', () => {
  it('reaches every clip of the file, also its detached sound, and no other', () => {
    const result = relinked([
      clip({ sourceInSec: 3 }),
      clip({ id: 'sound', kind: 'audio', trackId: 'A1' }),
      clip({ id: 'other', startFrame: 100, sourceRef: 'uploads/b' }),
    ])

    expect(result?.isShorter).toBe(false)

    expect(result?.project.clips).toMatchObject([
      { sourceRef: 'uploads/new', sourceInSec: 3, durationFrames: 48, sourceSize: { width: 1280 } },
      { sourceRef: 'uploads/new', label: 'new.mp4' },
      { sourceRef: 'uploads/b' },
    ])
  })

  it('moves the start back before it makes a clip shorter', () => {
    const late = relinked([clip({ sourceInSec: 50 })], { durationSec: 10 })
    const short = relinked([clip({ sourceInSec: 50 })], { durationSec: 1 })

    expect(late?.project.clips[0]).toMatchObject({ sourceInSec: 8, durationFrames: 48 })
    expect(late?.isShorter).toBe(false)
    expect(short?.project.clips[0]).toMatchObject({ sourceInSec: 0, durationFrames: 24 })
    expect(short?.isShorter).toBe(true)
  })

  it('refuses a file of another kind', () => {
    expect(relinked([clip({})], { kind: 'image' })).toBeNull()
    expect(relinked([clip({})], { kind: 'audio' })).toBeNull()
  })

  it('grades only the clips of the missing file, even when others show the new one', () => {
    const result = relinked(
      [
        clip({}),
        clip({ id: 'cool', sourceRef: 'uploads/new', grade: COOL, gradeVersionId: 'cooled' }),
        clip({ id: 'own', grade: COOL }),
        clip({ id: 'sound', kind: 'audio', trackId: 'A1' }),
      ],
      { grade: { grade: WARM, gradeVersionId: 'graded', isFinished: false } },
    )

    expect(result?.project.clips).toMatchObject([
      { grade: { warmth: 28 }, gradeVersionId: 'graded' },
      { grade: { warmth: -26 }, gradeVersionId: 'cooled' },
      { grade: { warmth: -26 }, gradeVersionId: null },
      { grade: null },
    ])
  })

  it('keeps the colors of a clip whose plain file was found again', () => {
    const copied = { grade: COOL, gradeVersionId: 'cooled' }

    const result = relinked([
      clip({ ...copied }),
      clip({ id: 'other', sourceRef: 'uploads/new', ...copied }),
    ])

    expect(result?.project.clips).toMatchObject([
      { grade: { warmth: -26 }, gradeVersionId: null },
      { grade: { warmth: -26 }, gradeVersionId: 'cooled' },
    ])
  })

  it('never grades a file that has its colors already', () => {
    const result = relinked([clip({ grade: COOL })], { grade: { ...PLAIN, isFinished: true } })

    expect(result?.project.clips[0]?.grade).toBeNull()
  })
})
