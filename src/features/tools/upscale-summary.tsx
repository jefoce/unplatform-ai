'use client'

import { isNil } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import { Price } from '@/ui/Price'

import type { UpscaleRunSize } from './upscale-action'

interface UpscaleSummaryProps {
  resultSize: UpscaleRunSize | null
  priceUsd: number | null
}

/**
 * Result size and optional price for one upscale run.
 */
export function UpscaleSummary(props: UpscaleSummaryProps) {
  const { resultSize, priceUsd } = props
  let resultLabel = 'Result size unknown'

  if (!isNil(resultSize)) {
    resultLabel = `Result ${String(resultSize.width)} × ${String(resultSize.height)}`
  }

  return (
    <>
      <p className="px-2 text-xs text-fg-2 tabular-nums">{resultLabel}</p>
      {!isNil(priceUsd) && (
        <p className="flex items-center justify-between px-2 text-xs text-fg-2">
          <span>Price</span>
          <Price current={priceUsd} format={formatUsd} />
        </p>
      )}
    </>
  )
}
