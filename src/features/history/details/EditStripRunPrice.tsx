'use client'

import { isNil } from 'lodash-es'

import { formatEstimate } from '@/core/pricing/format'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { cn } from '@/lib/cn'
import { SETTING_CHIP_CLASSES } from '@/ui/Chip'

interface EditStripRunPriceProps {
  run: ToolRunView
}

/**
 * Estimated price chip on a running Mask edit row.
 */
export function EditStripRunPrice(props: EditStripRunPriceProps) {
  const { run } = props

  if (run.kind !== 'mask' || isNil(run.estimatedUsd)) {
    return null
  }

  return (
    <span
      data-price-pill=""
      className={cn(SETTING_CHIP_CLASSES, 'shrink-0 border border-divider bg-transparent text-fg')}
    >
      {`≈ ${formatEstimate(run.estimatedUsd)}`}
    </span>
  )
}
