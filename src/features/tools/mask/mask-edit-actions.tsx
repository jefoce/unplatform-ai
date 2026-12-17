'use client'

import { InlineErrorSlot } from '@/features/shared/InlineErrorSlot'
import { Button } from '@/ui/Button'

import { MASK_CONTROL_CLASSES } from './mask-control'

interface MaskEditActionsProps {
  width: number
  height: number
  label: string
  hint: string | null
  error: string | null
  isApplying: boolean
  canApply: boolean
  canExport: boolean
  onCancel: () => void
  onApply: () => void
  onExport: () => void
}

/**
 * Footer actions shared by the record and prompt box mask modes.
 */
export function MaskEditActions(props: MaskEditActionsProps) {
  const { width, height, label, hint, error, isApplying, canApply, canExport } = props

  return (
    <div data-mask-actions className="flex items-center gap-3 px-1">
      <InlineErrorSlot
        message={error}
        fallback={hint ?? `${String(width)} × ${String(height)} px · editing ${label}`}
      />
      <div className="flex shrink-0 items-center gap-2">
        <Button
          variant="soft"
          size="footer"
          className={MASK_CONTROL_CLASSES}
          onClick={props.onCancel}
        >
          Cancel
        </Button>
        <Button
          variant="soft"
          size="footer"
          className={MASK_CONTROL_CLASSES}
          disabled={!canExport}
          onClick={props.onExport}
        >
          Export mask
        </Button>
        <Button
          variant="primary"
          size="footer"
          data-demo-apply="mask"
          className={MASK_CONTROL_CLASSES}
          loading={isApplying}
          disabled={!canApply}
          onClick={props.onApply}
        >
          Apply
        </Button>
      </div>
    </div>
  )
}
