'use client'

import { Button } from '@/ui/Button'

import { MASK_CONTROL_CLASSES } from './mask-control'

interface MaskEditActionsProps {
  width: number
  height: number
  label: string
  hint: string | null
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
  const { width, height, label, hint, isApplying, canApply, canExport } = props

  return (
    <div data-mask-actions className="flex items-center justify-between gap-3 px-1">
      <p className="min-w-0 flex-1 truncate text-xs text-fg-3">
        {hint ?? `${String(width)} × ${String(height)} px · editing ${label}`}
      </p>
      <div className="flex items-center gap-2">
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
