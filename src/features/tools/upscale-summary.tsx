'use client'

import { isNil } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import { progressView } from '@/core/progress'
import { Price } from '@/ui/Price'
import { ProgressBar } from '@/ui/ProgressBar'
import { Spinner } from '@/ui/Spinner'

import type { UpscaleRunSize } from './upscale-action'

interface UpscaleSummaryProps {
  resultSize: UpscaleRunSize | null
  priceUsd: number | null
  isRunning: boolean
  progress: number | null
}

/**
 * Result size, optional price and live progress for one upscale run.
 */
export function UpscaleSummary(props: UpscaleSummaryProps) {
  const { resultSize, priceUsd, isRunning, progress } = props
  const view = progressView({ phase: 'running', progress })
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
      <div className="min-h-1.5">
        {isRunning && view.kind === 'ring' && (
          <ProgressBar value={view.value / 100} label="Upscale progress" />
        )}
        {isRunning && view.kind === 'spinner' && <Spinner size={14} />}
      </div>
    </>
  )
}
