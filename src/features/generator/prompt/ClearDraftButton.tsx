'use client'

import { Eraser } from 'lucide-react'
import { toast } from 'sonner'

import { cn } from '@/lib/cn'
import { BAR_ICON_CLASSES } from '@/ui/Chip'
import { confirmAction } from '@/ui/confirm'
import { CONTROL_SQUARE_CLASSES } from '@/ui/control-size'
import { Tooltip } from '@/ui/Tooltip'

export type ClearDraftUndo = () => void

export const CLEAR_UNDO_MS = 5000

type ClearDraftVariant = 'ghost' | 'bar'

interface ClearDraftButtonProps {
  isDisabled: boolean
  onClear: () => ClearDraftUndo
  variant?: ClearDraftVariant
}

const VARIANTS = {
  ghost: `flex ${CONTROL_SQUARE_CLASSES.sm} shrink-0 items-center justify-center rounded-control text-fg-2 transition hover:bg-hover hover:text-fg`,
  bar: BAR_ICON_CLASSES,
} satisfies Record<ClearDraftVariant, string>

/** Icon button that clears the draft and offers one Undo. */
export function ClearDraftButton(props: ClearDraftButtonProps) {
  const { isDisabled, variant = 'ghost' } = props

  const clearWithUndo = (): void => {
    const undo = props.onClear()

    toast('Cleared', {
      duration: CLEAR_UNDO_MS,
      action: { label: 'Undo', onClick: undo },
    })
  }

  const handleClear = (): void => {
    void confirmAction({
      title: 'Clear prompt and inputs?',
      message: 'The prompt and attached inputs are cleared. Undo is offered for a moment.',
      confirmLabel: 'Clear',
      cancelLabel: 'Cancel',
      tone: 'danger',
    }).then((isConfirmed) => {
      if (isConfirmed) {
        clearWithUndo()
      }
    })
  }

  const disabledTitle = isDisabled ? 'Nothing to clear' : undefined

  return (
    <Tooltip content="Clear prompt and inputs">
      <button
        type="button"
        data-clear-draft
        data-landmark="clear-draft"
        aria-label="Clear prompt and inputs"
        title={disabledTitle}
        disabled={isDisabled}
        onClick={handleClear}
        className={cn(VARIANTS[variant], 'disabled:pointer-events-none disabled:opacity-40')}
      >
        <Eraser size={14} aria-hidden />
      </button>
    </Tooltip>
  )
}
