'use client'

import type { EditorClip } from '@/core/editor/types'
import type { GradeMatch } from '@/core/grade/grade'
import { GRADE_AMOUNT, type GradeSection } from '@/core/grade/sliders'
import { GradeLooks } from '@/features/tools/grade/GradeLooks'
import { GradeMatchRow } from '@/features/tools/grade/GradeMatchRow'
import { GradeSectionCard } from '@/features/tools/grade/GradeSectionCard'
import { Button } from '@/ui/Button'
import { SliderRow } from '@/ui/SliderRow'

import { useEditorStore } from '../editor-store'
import { timelineGradeWorker } from '../preview/grade-tables'
import { AdjustSection } from './AdjustSection'
import { PanelSection } from './PanelSection'
import { ShareButton } from './ShareButton'
import { useClipGrade } from './use-clip-grade'
import { useGradePicture } from './use-grade-picture'

interface GradeTabProps {
  clip: EditorClip
}

/** Vignette and blur are effects here, so the lens section would show them twice. */
const SECTIONS: readonly GradeSection[] = ['light', 'color', 'film']

function handleCommit(): void {
  useEditorStore.getState().commit()
}

/** The Grade tool on a clip. It shows in the player at once and ends up in the export. */
export function GradeTab(props: GradeTabProps) {
  const { clip } = props
  const draft = useClipGrade(clip)
  const stats = useGradePicture(clip.sourceRef)
  const worker = timelineGradeWorker()

  const handleStrength = (strength: number) => {
    draft.onPatch({ strength })
  }

  const handleMatch = (match: GradeMatch | null) => {
    draft.onPatch({ match })
  }

  return (
    <div data-grade-tab onPointerUp={handleCommit} onKeyUp={handleCommit}>
      <PanelSection title="Grade" action={<ShareButton style="grade" />}>
        <GradeLooks draft={draft} worker={worker} frameStats={stats} />
        <SliderRow
          label="Strength"
          value={draft.grade.strength}
          {...GRADE_AMOUNT}
          defaultValue={100}
          onChange={handleStrength}
        />
        <GradeMatchRow
          match={draft.grade.match}
          sourceStats={stats}
          worker={worker}
          onChange={handleMatch}
        />
        {SECTIONS.map((section) => {
          return <GradeSectionCard key={section} section={section} draft={draft} />
        })}
        {draft.isChanged && (
          <Button variant="ghost" size="sm" onClick={draft.onResetAll}>
            Reset grade
          </Button>
        )}
      </PanelSection>
      <AdjustSection clip={clip} />
    </div>
  )
}
