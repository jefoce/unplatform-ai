'use client'

import { isNil } from 'lodash-es'
import { Ban } from 'lucide-react'

import { cn } from '@/lib/cn'

import { PILL_CLASSES, PILL_LABEL_CLASSES, PILL_LABEL_SHOWN_CLASSES } from './status-tone'
import type { StatusView } from './status-view'
import { StatusPill } from './StatusPill'

interface ActiveRunPillProps {
  view: StatusView
  isLabelVisible: boolean
  priceText?: string | null
  onCancel?: () => void
  cancelLabel?: string
}

/**
 * Bottom-left active run marker shared by tool runs and mask edits.
 * The price sits above the pill and the cancel control fills the row.
 */
export function ActiveRunPill(props: ActiveRunPillProps) {
  const { view, isLabelVisible, priceText = null, cancelLabel = 'Cancel run' } = props

  return (
    <div className="flex w-full min-w-0 flex-col items-start gap-1">
      {!isNil(priceText) && (
        <span data-run-price className="max-w-full truncate text-xxs text-fg-2">
          {priceText}
        </span>
      )}
      <div data-run-row className="flex w-full min-w-0 items-center gap-2">
        <StatusPill
          label={view.label}
          help={view.help}
          tone={view.tone}
          isLabelVisible={isLabelVisible}
          progress={view.progressPercent}
          progressPhase={view.progressPhase}
        />
        {!isNil(props.onCancel) && (
          <button
            type="button"
            data-mask-run-cancel
            aria-label={cancelLabel}
            onClick={props.onCancel}
            className={cn(
              PILL_CLASSES,
              'ml-auto shrink-0 text-fg transition-colors hover:bg-hover-strong',
            )}
          >
            <Ban size={16} className="shrink-0" aria-hidden />
            <span data-status-label className={cn(PILL_LABEL_CLASSES, PILL_LABEL_SHOWN_CLASSES)}>
              Cancel
            </span>
          </button>
        )}
      </div>
    </div>
  )
}
