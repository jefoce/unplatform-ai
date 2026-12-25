'use client'

import { Ban } from 'lucide-react'
import type { MouseEvent } from 'react'

import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

import { PILL_CLASSES, PILL_LABEL_CLASSES, PILL_LABEL_SHOWN_CLASSES } from './status-tone'

interface StopRunProps {
  onCancel: () => void
  isLabelVisible: boolean
}

/** Ends a run on this Mac from its card, at any time. */
export function StopRun(props: StopRunProps) {
  const handleCancel = (event: MouseEvent) => {
    event.stopPropagation()
    props.onCancel()
  }

  return (
    <Tooltip content="Ends the run and frees the memory">
      <button
        type="button"
        data-stop-run
        aria-label="Cancel"
        onClick={handleCancel}
        className={cn(
          PILL_CLASSES,
          'ml-auto shrink-0 text-fg transition-colors hover:bg-hover-strong',
        )}
      >
        <Ban size={16} className="shrink-0" aria-hidden />
        <span
          data-status-label
          className={cn(PILL_LABEL_CLASSES, props.isLabelVisible && PILL_LABEL_SHOWN_CLASSES)}
        >
          Cancel
        </span>
      </button>
    </Tooltip>
  )
}
