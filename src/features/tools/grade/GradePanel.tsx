'use client'

import type { GradeMatch } from '@/core/grade/grade'
import { GRADE_AMOUNT, GRADE_SECTIONS } from '@/core/grade/sliders'
import { SliderRow } from '@/ui/SliderRow'

import { GradeCompareButton } from './GradeCompareButton'
import { GradeFooter } from './GradeFooter'
import { GradeLooks } from './GradeLooks'
import { GradeMatchRow } from './GradeMatchRow'
import { GradeSectionCard } from './GradeSectionCard'
import type { GradeDraft } from './use-grade-draft'
import type { GradePreviewState } from './use-grade-preview'

interface GradePanelProps {
  draft: GradeDraft
  preview: GradePreviewState
  isRegrade: boolean
  isReady: boolean
  isStarting: boolean
  onApply: () => void
  isComparing: boolean
  onCompareStart: () => void
  onCompareEnd: () => void
}

/**
 * Looks, strength, match and the four slider sections.
 */
export function GradePanel(props: GradePanelProps) {
  const { draft, preview, isRegrade, isReady, isStarting } = props
  const { grade } = draft
  const title = isRegrade ? 'Edit grade' : 'Grade'

  const handleStrength = (strength: number): void => {
    draft.onPatch({ strength })
  }

  const handleMatch = (match: GradeMatch | null): void => {
    draft.onPatch({ match })
  }

  return (
    <aside
      data-grade-panel
      className="relative flex size-full min-h-0 flex-col gap-3 overflow-hidden rounded-control border border-line bg-page-2 p-3"
    >
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 pr-10">
        <h2 className="px-1 text-sm font-semibold text-fg">{title}</h2>
        <GradeCompareButton
          isComparing={props.isComparing}
          onStart={props.onCompareStart}
          onEnd={props.onCompareEnd}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
        <GradeLooks draft={draft} worker={preview.worker} frameStats={preview.sourceStats} />
        <SliderRow
          label="Strength"
          value={grade.strength}
          {...GRADE_AMOUNT}
          defaultValue={100}
          onChange={handleStrength}
        />
        <GradeMatchRow
          match={grade.match}
          sourceStats={preview.sourceStats}
          worker={preview.worker}
          onChange={handleMatch}
        />
        {GRADE_SECTIONS.map((section) => {
          return <GradeSectionCard key={section} section={section} draft={draft} />
        })}
      </div>
      <GradeFooter
        draft={draft}
        sourceStats={preview.sourceStats}
        isReady={isReady}
        isStarting={isStarting}
        onApply={props.onApply}
      />
    </aside>
  )
}
