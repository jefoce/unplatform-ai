'use client'

import type { MaskModelSwitch } from '@/features/shared/mask-editor-request'
import { Button } from '@/ui/Button'

interface MaskModelHeaderProps {
  switchState: MaskModelSwitch
  onSwitch: () => void
}

/**
 * Banner that offers a switch when the model cannot take mask references.
 */
export function MaskModelHeader(props: MaskModelHeaderProps) {
  const { switchState } = props

  return (
    <div
      data-mask-model-header
      className="mb-2 flex items-center justify-between gap-2 rounded-control bg-hover px-3 py-2"
    >
      <p className="text-xs text-fg-2">{switchState.reason}</p>

      <Button data-mask-model-switch size="sm" variant="soft" onClick={props.onSwitch}>
        {switchState.label}
      </Button>
    </div>
  )
}
