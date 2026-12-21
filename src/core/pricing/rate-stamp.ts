import { isEmpty, isNil } from 'lodash-es'

import type { PriceLine } from './line-types'
import { hasBilling, type PricingConfig } from './types'

function dimsPart(value: boolean | string | undefined): string {
  if (isNil(value)) {
    return ''
  }

  return String(value)
}

/**
 * Deterministic fingerprint of the provider lines a quote used.
 * A learned price is valid only while this stamp matches.
 */
export function rateStampOf(lines: readonly PriceLine[]): string | null {
  if (isEmpty(lines)) {
    return null
  }

  const entries = lines.map((line) => {
    const { dims } = line

    return [
      line.billable,
      line.unit,
      String(line.rateUsd),
      dimsPart(dims.resolution),
      dimsPart(dims.quality),
      dimsPart(dims.audio),
      dimsPart(dims.videoInput),
    ].join('|')
  })

  entries.sort()

  return entries.join('\n')
}

/**
 * True for billing models that price exact provider lines.
 */
export function hasExactLinePricing(pricing: PricingConfig): boolean {
  if (!hasBilling(pricing)) {
    return false
  }

  const { kind } = pricing.billing

  return kind === 'imagePerImage' || kind === 'perSecond'
}

interface RateStampValidParams {
  storedStamp: string | undefined
  currentStamp: string | null
  isExactLine: boolean
}

/**
 * Stamped runs match only the same rates. Unstamped legacy runs calibrate
 * token-approximate models only.
 */
export function isRateStampValid(params: RateStampValidParams): boolean {
  const { storedStamp, currentStamp, isExactLine } = params

  if (!isNil(storedStamp)) {
    return !isNil(currentStamp) && storedStamp === currentStamp
  }

  return !isExactLine
}
