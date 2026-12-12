'use client'

import { isNil } from 'lodash-es'
import { Wallet } from 'lucide-react'

import { CREDIT_DANGER_USD, CREDIT_WARN_USD } from '@/core/constants'
import { formatBalance } from '@/core/pricing/format'
import type { CreditsInfo } from '@/core/types'
import { useCredits } from '@/lib/api/credits'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Tooltip } from '@/ui/Tooltip'

import { CreditsPopover } from './CreditsPopover'

interface CreditsSummary {
  text: string
  amount: number | null
}

function summarize(credits: CreditsInfo | undefined): CreditsSummary {
  if (!credits) {
    return { text: '--', amount: null }
  }

  if (!isNil(credits.balance)) {
    return { text: formatBalance(credits.balance), amount: credits.balance }
  }

  if (!isNil(credits.keyLimitRemaining)) {
    return { text: formatBalance(credits.keyLimitRemaining), amount: credits.keyLimitRemaining }
  }

  if (!isNil(credits.usageDaily)) {
    return { text: `Today ${formatBalance(credits.usageDaily)}`, amount: null }
  }

  return { text: '--', amount: null }
}

/**
 * Balance tone.
 */
function toneFor(amount: number | null): string {
  if (isNil(amount)) {
    return 'text-fg-2'
  }

  if (amount < CREDIT_DANGER_USD) {
    return 'text-danger'
  }

  if (amount < CREDIT_WARN_USD) {
    return 'text-amber'
  }

  return 'text-fg'
}

/**
 * OpenRouter balance pill.
 * Warning colors only, never blocks Generate.
 */
export function CreditsBadge() {
  const { credits, isLoading } = useCredits()
  const { text, amount } = summarize(credits)
  const tone = toneFor(amount)
  const isLow = !isNil(amount) && amount < CREDIT_WARN_USD

  let label = `${text} credits`

  if (isLoading) {
    label = 'Credits loading'
  }

  if (isLow) {
    label = `${label}, low balance`
  }

  return (
    <Popover>
      <Tooltip content={credits?.error}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={label}
            aria-busy={isLoading}
            className="inline-flex h-7 items-center gap-1.5 rounded-control glass-control px-2 text-xs font-medium"
          >
            <Wallet size={12} className="text-fg-2" aria-hidden />
            {isLoading && (
              <span className="inline-block h-3 w-8 animate-pulse rounded-chip bg-surface-2" />
            )}
            {!isLoading && <span className={tone}>{text}</span>}
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-72">
        <CreditsPopover />
      </PopoverContent>
    </Popover>
  )
}
