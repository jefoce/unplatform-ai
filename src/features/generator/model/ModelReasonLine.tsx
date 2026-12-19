'use client'

import { Tooltip } from '@/ui/Tooltip'

import { MODEL_REASON_CLASSES } from './model-row-classes'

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
      <span id={id} className={MODEL_REASON_CLASSES}>
        {reason}
      </span>
    )
  }

  return (
    <Tooltip content={reason}>
      <span id={id} tabIndex={0} className={MODEL_REASON_CLASSES}>
        Update the Unplatform AI node pack in ComfyUI
      </span>
    </Tooltip>
  )
}
