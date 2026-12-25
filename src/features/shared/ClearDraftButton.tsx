'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'
import { Eraser } from 'lucide-react'
import { toast } from 'sonner'

import { cn } from '@/lib/cn'
import { BAR_ICON_CLASSES } from '@/ui/Chip'
import { confirmAction } from '@/ui/confirm'
import { CONTROL_SQUARE_CLASSES } from '@/ui/control-size'
import { Tooltip } from '@/ui/Tooltip'

import { CLEAR_UNDO_MS, type ClearedDraft } from './clear-draft'

type ToastId = ReturnType<typeof toast>

type ClearDraftVariant = 'ghost' | 'bar'

interface ClearDraftButtonProps {
  isDisabled: boolean
  onClear: () => ClearedDraft
  variant?: ClearDraftVariant
}

const VARIANTS = {
  ghost: `flex ${CONTROL_SQUARE_CLASSES.sm} shrink-0 items-center justify-center rounded-control text-fg-2 transition hover:bg-hover hover:text-fg`,
  bar: BAR_ICON_CLASSES,
} satisfies Record<ClearDraftVariant, string>

/** Icon button that clears the draft and offers one Undo. */
export function ClearDraftButton(props: ClearDraftButtonProps) {
  const { isDisabled, variant = 'ghost' } = props

  const toastRef = useRef<ToastId | null>(null)

  const clearWithUndo = (): void => {
    const { undo, finalize } = props.onClear()

    // Only the last clear can be undone, so its offer replaces the one before.
    if (!isNil(toastRef.current)) {
      toast.dismiss(toastRef.current)
    }

    // The toast stays longer while hovered, so its end and not a timer closes the offer.
    toastRef.current = toast('Cleared', {
      duration: CLEAR_UNDO_MS,
      action: { label: 'Undo', onClick: undo },
      onAutoClose: finalize,
      onDismiss: finalize,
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
