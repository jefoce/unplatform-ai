'use client'

import { GRADE_AMOUNT } from '@/core/grade/sliders'
import { SliderRow } from '@/ui/SliderRow'

import type { GradeDraft } from './use-grade-draft'

interface GradeAmountsProps {
  draft: GradeDraft
}

/**
 * How much of the colors and how much of the film and lens effects shows.
 */
export function GradeAmounts(props: GradeAmountsProps) {
  const { draft } = props

  const handleStrength = (strength: number): void => {
    draft.onPatch({ strength })
  }

  const handleEffects = (effects: number): void => {
    draft.onPatch({ effects })
  }

  return (
    <>
      <SliderRow
        label="Strength"
        value={draft.grade.strength}
        {...GRADE_AMOUNT}
        defaultValue={100}
        onChange={handleStrength}
      />
      <SliderRow
        label="Effects"
        value={draft.grade.effects}
        {...GRADE_AMOUNT}
        defaultValue={100}
        onChange={handleEffects}
      />
    </>
  )
}
