'use client'

import { GRADE_SLIDERS, type GradeSliderId } from '@/core/grade/sliders'
import { SliderRow } from '@/ui/SliderRow'

import type { GradeDraft } from './use-grade-draft'

interface GradeSliderRowProps {
  id: GradeSliderId
  draft: GradeDraft
  isDisabled: boolean
}

function stopsText(value: number): string {
  return value.toFixed(2)
}

/**
 * One slider of the draft.
 */
export function GradeSliderRow(props: GradeSliderRowProps) {
  const { id, draft, isDisabled } = props
  const { label, min, max, step } = GRADE_SLIDERS[id]
  const format = id === 'exposure' ? stopsText : undefined

  const handleChange = (value: number): void => {
    draft.onPatch({ [id]: value })
  }

  return (
    <SliderRow
      label={label}
      value={draft.grade[id]}
      min={min}
      max={max}
      step={step}
      isDisabled={isDisabled}
      format={format}
      onChange={handleChange}
    />
  )
}
