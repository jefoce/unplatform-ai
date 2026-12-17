'use client'

import { isNil } from 'lodash-es'

import { formatEstimate } from '@/core/pricing/format'
import type { ToolRunView } from '@/features/tools/tool-run-types'

interface EditStripRunPriceProps {
  run: ToolRunView
}

/**
 * Estimated price on a running Mask edit row, after the size.
 */
export function EditStripRunPrice(props: EditStripRunPriceProps) {
  const { run } = props

  if (run.kind !== 'mask' || isNil(run.estimatedUsd)) {
    return null
  }

  return (
    <span data-run-price className="text-fg-2 tabular-nums">
      {formatEstimate(run.estimatedUsd)}
    </span>
  )
}
