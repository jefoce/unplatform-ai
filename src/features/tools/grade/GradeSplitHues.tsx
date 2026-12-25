'use client'

import { GRADE_HUE } from '@/core/grade/sliders'
import { SliderRow } from '@/ui/SliderRow'

import type { GradeDraft } from './use-grade-draft'

interface GradeSplitHuesProps {
  draft: GradeDraft
  isDisabled: boolean
}

/**
 * Hues of the split tone, for the shadows and for the highlights.
 */
export function GradeSplitHues(props: GradeSplitHuesProps) {
  const { draft, isDisabled } = props
  const { grade } = draft

  const handleShadowHue = (splitShadowHue: number): void => {
    draft.onPatch({ splitShadowHue })
  }

  const handleHighlightHue = (splitHighlightHue: number): void => {
    draft.onPatch({ splitHighlightHue })
  }

  return (
    <>
      <SliderRow
        label="Shadow hue"
        value={grade.splitShadowHue}
        {...GRADE_HUE}
        defaultValue={230}
        isDisabled={isDisabled}
        onChange={handleShadowHue}
      />
      <SliderRow
        label="Highlight hue"
        value={grade.splitHighlightHue}
        {...GRADE_HUE}
        defaultValue={70}
        isDisabled={isDisabled}
        onChange={handleHighlightHue}
      />
    </>
  )
}
