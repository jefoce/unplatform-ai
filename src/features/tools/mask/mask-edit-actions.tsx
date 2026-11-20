'use client'

import { Button } from '@/ui/Button'

interface MaskEditActionsProps {
  width: number
  height: number
  label: string
  isCutting: boolean
  canCutout: boolean
  canExport: boolean
  onCancel: () => void
  onCutout: () => void
  onExport: () => void
}

export function MaskEditActions(props: MaskEditActionsProps) {
  const { width, height, label, isCutting, canCutout, canExport } = props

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
          loading={isCutting}
          disabled={!canCutout}
          onClick={props.onCutout}
        >
          Cut out
        </Button>
      </div>
    </div>
  )
}
