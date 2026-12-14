'use client'

import type { MaskModelSwitch } from '@/features/shared/mask-editor-request'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { WARNING_SURFACE_CLASSES } from '@/ui/warning-surface'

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
      className={cn(
        'mb-2 flex items-center justify-between gap-2 rounded-control glass px-3 py-2',
        WARNING_SURFACE_CLASSES,
      )}
    >
      <p className="text-xs text-fg-2">{switchState.reason}</p>

      <Button data-mask-model-switch size="sm" variant="soft" onClick={props.onSwitch}>
        {switchState.label}
      </Button>
    </div>
  )
}
