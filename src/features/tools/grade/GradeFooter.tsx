'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { PictureStats } from '@/core/grade/grade'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import { useGradeClipboard } from './grade-clipboard'
import { cancelGradeEditor } from './grade-editor-store'
import type { GradeDraft } from './use-grade-draft'

interface GradeFooterProps {
  draft: GradeDraft
  sourceStats: PictureStats | null
  isReady: boolean
  isStarting: boolean
  onApply: () => void
}

/**
 * Reset, copy and paste on top, Cancel and Apply below.
 */
export function GradeFooter(props: GradeFooterProps) {
  const { draft, sourceStats, isReady, isStarting } = props

  const copied = useGradeClipboard((state) => {
    return state.grade
  })

  const copy = useGradeClipboard((state) => {
    return state.copy
  })

  const handleCopy = (): void => {
    copy(draft.grade)
    toast.success('Adjustments copied')
  }

  const handlePaste = (): void => {
    if (isNil(copied)) {
      return
    }

    let { match } = copied

    // The match measures the picture it changes, so it is measured again on this one.
    if (!isNil(match) && !isNil(sourceStats)) {
      match = { ...match, source: sourceStats }
    }

    draft.onPatch({ ...copied, match })
  }

  return (
    <div className="flex shrink-0 flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        <Button variant="soft" size="sm" data-grade-reset onClick={draft.onResetAll}>
          Reset all
        </Button>
        <Button variant="soft" size="sm" data-grade-copy onClick={handleCopy}>
          Copy
        </Button>
        <Button
          variant="soft"
          size="sm"
          data-grade-paste
          disabled={isNil(copied)}
          onClick={handlePaste}
        >
          Paste
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" data-grade-cancel onClick={cancelGradeEditor}>
          Cancel
        </Button>
        <Tooltip content={draft.applyReason}>
          <span className="flex">
            <Button
              variant="primary"
              className="w-full"
              data-grade-apply
              loading={isStarting}
              disabled={!isReady || !isNil(draft.applyReason)}
              onClick={props.onApply}
            >
              Apply
            </Button>
          </span>
        </Tooltip>
      </div>
    </div>
  )
}
