'use client'

import { GRAIN_SIZES, type GrainSize } from '@/core/grade/grade'
import { SegmentedControl } from '@/ui/SegmentedControl'

import type { GradeDraft } from './use-grade-draft'

interface GradeGrainSizeProps {
  draft: GradeDraft
}

const OPTIONS = GRAIN_SIZES.map((size) => {
  return { value: size, label: size }
})

/**
 * Film format behind the grain. Smaller film shows larger grain.
 */
export function GradeGrainSize(props: GradeGrainSizeProps) {
  const { draft } = props

  const handleSize = (grainSize: GrainSize): void => {
    draft.onPatch({ grainSize })
  }

  return (
    <SegmentedControl
      label="Grain size"
      size="sm"
      options={OPTIONS}
      value={draft.grade.grainSize}
      onChange={handleSize}
    />
  )
}
