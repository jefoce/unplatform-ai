'use client'

import { isNil, uniqBy } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import {
  upscaleResultLabel,
  type UpscaleResultSize,
  upscaleSummaryLabel,
} from '@/core/tools/upscale/result-size'
import { Price } from '@/ui/Price'

interface UpscaleSummaryProps {
  resultSizes: readonly UpscaleResultSize[]
  priceUsd: number | null
}

/**
 * Result size and optional price for one or more upscale runs.
 * Different sizes show "Mixed sizes" and list each in the tooltip.
 */
export function UpscaleSummary(props: UpscaleSummaryProps) {
  const { resultSizes, priceUsd } = props

  const distinct = uniqBy(resultSizes, (size) => {
    return upscaleResultLabel(size)
  })

  let title: string | undefined

  if (distinct.length > 1) {
    title = distinct.map(upscaleResultLabel).join(', ')
  }

  return (
    <>
      <p title={title} className="px-2 text-xs text-fg-2 tabular-nums">
        {upscaleSummaryLabel(resultSizes)}
      </p>
      {!isNil(priceUsd) && (
        <p className="flex items-center justify-between px-2 text-xs text-fg-2">
          <span>Price</span>
          <Price current={priceUsd} format={formatUsd} />
        </p>
      )}
    </>
  )
}
