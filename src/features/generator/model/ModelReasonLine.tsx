'use client'

import { Tooltip } from '@/ui/Tooltip'

interface ModelReasonLineProps {
  reason: string
}

const NODE_CLASS_MISSING = /^node class .+ is not installed$/i

/**
 * Reason line in a custom model row.
 * Node-class reasons get a friendly hint and the raw text in the tooltip.
 */
export function ModelReasonLine(props: ModelReasonLineProps) {
  const { reason } = props

  if (!NODE_CLASS_MISSING.test(reason)) {
    return <span className="mt-1 block text-xs text-fg-2">{reason}</span>
  }

  return (
    <Tooltip content={reason}>
      <span tabIndex={0} className="mt-1 block text-xs text-fg-2">
        Update the Unplatform AI node pack in ComfyUI
      </span>
    </Tooltip>
  )
}
