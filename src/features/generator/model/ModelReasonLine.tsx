'use client'

import { Tooltip } from '@/ui/Tooltip'

interface ModelReasonLineProps {
  id: string
  reason: string
}

const NODE_CLASS_MISSING = /^node class .+ is not installed$/i

/**
 * Reason line in a custom model row.
 * Node-class reasons get a friendly hint and the raw text in the tooltip.
 */
export function ModelReasonLine(props: ModelReasonLineProps) {
  const { id, reason } = props

  if (!NODE_CLASS_MISSING.test(reason)) {
    return (
      <span id={id} className="mt-1 block text-xs text-fg-2">
        {reason}
      </span>
    )
  }

  return (
    <Tooltip content={reason}>
      <span id={id} tabIndex={0} className="mt-1 block text-xs text-fg-2">
        Update the Unplatform AI node pack in ComfyUI
      </span>
    </Tooltip>
  )
}
