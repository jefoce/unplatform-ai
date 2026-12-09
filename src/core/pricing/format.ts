import { isNil } from 'lodash-es'

import type { PriceSource } from '../schemas/generation-record'

/**
 * Sub-cent prices keep up to three significant decimals.
 * A cent or more keeps two decimals.
 */
export function formatUsd(value: number): string {
  if (value > 0 && value < 0.01) {
    return `$${subCentText(value)}`
  }

  return `$${value.toFixed(2)}`
}

export function formatEstimate(value: number): string {
  return `\u2248 ${formatUsd(value)}`
}

export function formatRate(value: number): string {
  const decimals = Math.round(value * 1000) % 10 === 0 ? 2 : 3

  return `$${value.toFixed(decimals)}/s`
}

interface PriceTextParams {
  usd: number | null
  priceSource: PriceSource
}

/**
 * Free for a local run.
 * Unknown when the source has no price.
 * Otherwise the amount through the given formatter.
 */
function priceText(params: PriceTextParams, formatAmount: (value: number) => string): string {
  const { usd, priceSource } = params

  if (priceSource === 'local') {
    return 'Free'
  }

  if (isNil(usd) || priceSource === 'unknown') {
    return 'Unknown'
  }

  return formatAmount(usd)
}

/**
 * Free for a local run.
 * Unknown when the source has no price.
 * Otherwise the amount.
 */
export function formatPrice(params: PriceTextParams): string {
  return priceText(params, formatUsd)
}

/**
 * Free for a local run.
 * Unknown when the source has no price.
 * Otherwise the estimate with the marker.
 */
export function formatPriceEstimate(params: PriceTextParams): string {
  return priceText(params, formatEstimate)
}

function subCentText(value: number): string {
  const text = value.toPrecision(3)

  if (text.includes('e')) {
    return text
  }

  return text.replace(/\.?0+$/, '')
}
