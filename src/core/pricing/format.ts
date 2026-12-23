import { isNil } from 'lodash-es'

import type { PriceSource } from '../schemas/generation-record'

const MILLI_CENTS_PER_USD = 100_000
const MIN_VISIBLE_USD = 0.0005
const CENT_USD = 0.01
const DOLLAR_USD = 1

function toMilliCents(value: number): number {
  return Math.round(value * MILLI_CENTS_PER_USD)
}

function decimalText(milliCents: number, decimals: number): string {
  const step = 10 ** (5 - decimals)
  const units = Math.round(milliCents / step)
  const base = 10 ** decimals
  const whole = Math.floor(units / base)
  const fraction = units - whole * base

  return `${String(whole)}.${String(fraction).padStart(decimals, '0')}`
}

function trimToTwo(text: string): string {
  return text.replace(/(\.\d{2})0+$/, '$1')
}

/**
 * USD text rounded half up in whole milli-cents.
 * Keeps three decimals below a dollar and two decimals at or above it.
 */
export function formatUsd(value: number): string {
  if (!(value > 0)) {
    return '$0.00'
  }

  if (value < MIN_VISIBLE_USD) {
    return '<$0.001'
  }

  const milliCents = toMilliCents(value)

  if (value < CENT_USD) {
    return `$${decimalText(milliCents, 3)}`
  }

  if (value < DOLLAR_USD) {
    return `$${trimToTwo(decimalText(milliCents, 3))}`
  }

  return `$${decimalText(milliCents, 2)}`
}

/**
 * Fraction saved from one quote's list and current amounts.
 * Non-positive when the current amount is not below the list amount.
 */
export function discountFraction(current: number | null, list: number | null | undefined): number {
  if (isNil(current) || isNil(list) || list <= 0 || list <= current) {
    return 0
  }

  return (list - current) / list
}

/**
 * Account amounts keep two decimals.
 */
export function formatBalance(value: number): string {
  if (!(value > 0)) {
    return '$0.00'
  }

  return `$${decimalText(toMilliCents(value), 2)}`
}

export function formatEstimate(value: number): string {
  return `\u2248 ${formatUsd(value)}`
}

export function formatRate(value: number): string {
  return `${formatUsd(value)}/s`
}

type StartPriceUnit = 'second' | 'image'

interface StartPriceParams {
  usd: number
  isApproximate: boolean
  unit: StartPriceUnit
}

function startAmount(params: StartPriceParams): string {
  const { usd, isApproximate } = params

  if (isApproximate) {
    return formatEstimate(usd)
  }

  return formatUsd(usd)
}

/**
 * Short starting price for a model row. No "from", a trailing plus:
 * "$0.03/s+", "≈ $0.067/s+", "$0.034+".
 */
export function formatStartPrice(params: StartPriceParams): string {
  const { unit } = params
  const perSecond = unit === 'second' ? '/s' : ''

  return `${startAmount(params)}${perSecond}+`
}

/**
 * Readable starting price for a screen reader: "from $0.03 per second".
 */
export function formatStartPriceLabel(params: StartPriceParams): string {
  const { unit } = params
  const per = unit === 'second' ? 'per second' : 'per image'

  return `from ${startAmount(params)} ${per}`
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

  if (priceSource === 'unknown' || isNil(usd)) {
    return 'Unknown'
  }

  return formatAmount(usd)
}

export function formatPrice(params: PriceTextParams): string {
  return priceText(params, formatUsd)
}

export function formatPriceEstimate(params: PriceTextParams): string {
  return priceText(params, formatEstimate)
}
