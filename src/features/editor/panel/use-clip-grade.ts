'use client'

import { isNil } from 'lodash-es'

import type { EditorClip } from '@/core/editor/types'
import {
  type Grade,
  isNeutralGrade,
  NEUTRAL_GRADE,
  patchGrade,
  resetGradeSection,
  toggleGradeSection,
} from '@/core/grade/grade'
import { applyLook, type GradeLookOption } from '@/core/grade/looks'
import type { GradeSection } from '@/core/grade/sliders'
import type { GradeDraft } from '@/features/tools/grade/use-grade-draft'

import { changeSelected, editSelected } from '../editor-commands'

type GradeChange = (grade: Grade) => Grade

function gradeChange(change: GradeChange): (clip: EditorClip) => EditorClip {
  return (clip) => {
    return { ...clip, grade: change(clip.grade ?? NEUTRAL_GRADE), gradeVersionId: null }
  }
}

/** While a slider moves. The panel ends the step when the pointer or key is up. */
function handlePatch(patch: Partial<Grade>): void {
  changeSelected(
    gradeChange((grade) => {
      return patchGrade(grade, patch)
    }),
  )
}

function handleLook(look: GradeLookOption): void {
  editSelected(
    gradeChange((grade) => {
      return applyLook(grade, look)
    }),
  )
}

function handleToggleSection(section: GradeSection): void {
  editSelected(
    gradeChange((grade) => {
      return toggleGradeSection(grade, section)
    }),
  )
}

function handleResetSection(section: GradeSection): void {
  editSelected(
    gradeChange((grade) => {
      return resetGradeSection(grade, section)
    }),
  )
}

function handleResetAll(): void {
  editSelected((clip) => {
    return { ...clip, grade: null, gradeVersionId: null }
  })
}

/** The grade of a clip for the controls of the Grade tool. Changes show at once, there is no Apply. */
export function useClipGrade(clip: EditorClip): GradeDraft {
  return {
    grade: clip.grade ?? NEUTRAL_GRADE,
    // A picture lasts a while here, so its grain and shake move.
    isStill: false,
    isChanged: !isNil(clip.grade) && !isNeutralGrade(clip.grade),
    applyReason: null,
    onPatch: handlePatch,
    onLook: handleLook,
    onToggleSection: handleToggleSection,
    onResetSection: handleResetSection,
    onResetAll: handleResetAll,
  }
}
