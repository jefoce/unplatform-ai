'use client'

import { Button } from '@/ui/Button'

interface MaskEditActionsProps {
  width: number
  height: number
  label: string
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
  const { width, height, label, isApplying, canApply, canExport } = props

  return (
    <div data-mask-actions className="flex items-center justify-between gap-3 px-1">
      <p className="text-xs text-fg-3">
        {width} × {height} px · editing {label}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={props.onCancel}>
          Cancel
        </Button>
        <Button variant="outline" size="sm" disabled={!canExport} onClick={props.onExport}>
          Export mask
        </Button>
        <Button
          variant="primary"
          size="sm"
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
