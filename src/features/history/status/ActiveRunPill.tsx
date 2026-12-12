'use client'

import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { SETTING_CHIP_CLASSES } from '@/ui/Chip'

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
 * The price and cancel control only show when the card owns the run.
 */
export function ActiveRunPill(props: ActiveRunPillProps) {
  const { view, isLabelVisible, priceText = null, cancelLabel = 'Cancel run' } = props

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <StatusPill
        label={view.label}
        help={view.help}
        tone={view.tone}
        isLabelVisible={isLabelVisible}
        progress={view.progressPercent}
        progressPhase={view.progressPhase}
      />
      {!isNil(priceText) && (
        <span
          data-price-pill=""
          className={cn(SETTING_CHIP_CLASSES, 'border border-divider bg-surface text-fg-2')}
        >
          {priceText}
        </span>
      )}
      {!isNil(props.onCancel) && (
        <Button
          size="sm"
          variant="ghost"
          className="h-6 rounded-control bg-surface px-2 text-xxs font-semibold text-fg-2"
          aria-label={cancelLabel}
          onClick={props.onCancel}
        >
          Cancel
        </Button>
      )}
    </div>
  )
}
