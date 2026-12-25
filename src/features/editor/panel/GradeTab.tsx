'use client'

import { isNil } from 'lodash-es'

import type { EditorClip } from '@/core/editor/types'
import type { GradeMatch } from '@/core/grade/grade'
import { GRADE_SECTIONS } from '@/core/grade/sliders'
import { useGradeClipboard } from '@/features/tools/grade/grade-clipboard'
import { GradeAmounts } from '@/features/tools/grade/GradeAmounts'
import { GradeLooks } from '@/features/tools/grade/GradeLooks'
import { GradeMatchRow } from '@/features/tools/grade/GradeMatchRow'
import { GradeSectionCard } from '@/features/tools/grade/GradeSectionCard'
import { toastError } from '@/lib/notify'
import { Button } from '@/ui/Button'

import { useEditorStore } from '../editor-store'
import { timelineGradeWorker } from '../preview/grade-tables'
import { copyClipGrade, pasteClipGrade } from '../style-commands'
import { AdjustSection } from './AdjustSection'
import { PanelSection } from './PanelSection'
import { StyleActions } from './StyleActions'
import { useClipGrade } from './use-clip-grade'
import { useGradePicture } from './use-grade-picture'

interface GradeTabProps {
  clip: EditorClip
}

function handleCommit(): void {
  useEditorStore.getState().commit()
}

function handlePaste(): void {
  pasteClipGrade().catch(toastError)
}

/** The Grade tool on a clip. It shows in the player at once and ends up in the export. */
export function GradeTab(props: GradeTabProps) {
  const { clip } = props
  const draft = useClipGrade(clip)
  const stats = useGradePicture(clip.sourceRef)
  const worker = timelineGradeWorker()

  const canPaste = useGradeClipboard((state) => {
    return !isNil(state.grade)
  })

  const handleCopy = () => {
    copyClipGrade(clip)
  }

  const actions = (
    <StyleActions style="grade" canPaste={canPaste} onCopy={handleCopy} onPaste={handlePaste} />
  )

  const handleMatch = (match: GradeMatch | null) => {
    draft.onPatch({ match })
  }

  return (
    <div data-grade-tab onPointerUp={handleCommit} onKeyUp={handleCommit}>
      <PanelSection title="Adjust" action={actions}>
        <GradeLooks draft={draft} worker={worker} frameStats={stats} />
        <GradeAmounts draft={draft} />
        <GradeMatchRow
          match={draft.grade.match}
          sourceStats={stats}
          worker={worker}
          onChange={handleMatch}
        />
        {GRADE_SECTIONS.map((section) => {
          return <GradeSectionCard key={section} section={section} draft={draft} />
        })}
        {draft.isChanged && (
          <Button variant="ghost" size="sm" onClick={draft.onResetAll}>
            Reset adjustments
          </Button>
        )}
      </PanelSection>
      <AdjustSection clip={clip} />
    </div>
  )
}
