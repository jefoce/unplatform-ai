'use client'

import { useState } from 'react'

import {
  type Grade,
  isNeutralGrade,
  isSameGrade,
  NEUTRAL_GRADE,
  patchGrade,
  resetGradeSection,
  toggleGradeSection,
} from '@/core/grade/grade'
import { applyLook, type GradeLookOption } from '@/core/grade/looks'
import type { GradeSection } from '@/core/grade/sliders'

export interface GradeDraft {
  grade: Grade

  /** A picture that never moves. Film shake and flicker stay out of its panel. */
  isStill: boolean
  isChanged: boolean
  applyReason: string | null
  onPatch: (patch: Partial<Grade>) => void
  onLook: (look: GradeLookOption) => void
  onToggleSection: (section: GradeSection) => void
  onResetSection: (section: GradeSection) => void
  onResetAll: () => void
}

/**
 * Draft of one grade. Nothing leaves it before Apply.
 */
export function useGradeDraft(initial: Grade, isStill: boolean): GradeDraft {
  const [grade, setGrade] = useState(initial)
  const isChanged = !isSameGrade(grade, initial)
  let applyReason: string | null = null

  if (isNeutralGrade(grade)) {
    applyReason = 'Change something first'
  } else if (!isChanged) {
    applyReason = 'This version already has these settings'
  }

  const handlePatch = (patch: Partial<Grade>): void => {
    setGrade((current) => {
      return patchGrade(current, patch)
    })
  }

  const handleLook = (look: GradeLookOption): void => {
    setGrade((current) => {
      return applyLook(current, look)
    })
  }

  const handleToggleSection = (section: GradeSection): void => {
    setGrade((current) => {
      return toggleGradeSection(current, section)
    })
  }

  const handleResetSection = (section: GradeSection): void => {
    setGrade((current) => {
      return resetGradeSection(current, section)
    })
  }

  const handleResetAll = (): void => {
    setGrade(NEUTRAL_GRADE)
  }

  return {
    grade,
    isStill,
    isChanged,
    applyReason,
    onPatch: handlePatch,
    onLook: handleLook,
    onToggleSection: handleToggleSection,
    onResetSection: handleResetSection,
    onResetAll: handleResetAll,
  }
}
