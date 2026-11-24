'use client'

import { Button } from '@/ui/Button'

interface ToolPanelFooterProps {
  primaryLabel: string
  isPrimaryDisabled: boolean
  onCancel: () => void
  onPrimary: () => void
}

/**
 * Cancel and primary row shared by every tool panel.
 */
export function ToolPanelFooter(props: ToolPanelFooterProps) {
  const { primaryLabel, isPrimaryDisabled } = props

  return (
    <div className="flex items-center justify-end gap-2">
      <Button variant="soft" className="h-9" onClick={props.onCancel}>
        Cancel
      </Button>

      <Button
        variant="primary"
        className="h-9"
        disabled={isPrimaryDisabled}
        onClick={props.onPrimary}
      >
        {primaryLabel}
      </Button>
    </div>
  )
}
