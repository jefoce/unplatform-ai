'use client'

import { isNil } from 'lodash-es'
import { TriangleAlert } from 'lucide-react'

import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

import { useProviderFailingReason } from './provider-failing-store'

export const PROVIDER_FAILING_TEXT = 'Failing at the provider right now'

interface ProviderFailingWarningProps {
  modelId: string
  className?: string
}

/**
 * Small inline warning when the last two submits failed at the provider.
 */
export function ProviderFailingWarning(props: ProviderFailingWarningProps) {
  const { modelId, className } = props
  const reason = useProviderFailingReason(modelId)

  if (isNil(reason)) {
    return null
  }

  return (
    <Tooltip content={reason}>
      <span
        data-provider-failing
        tabIndex={0}
        aria-label={`${PROVIDER_FAILING_TEXT}: ${reason}`}
        className={cn(
          'inline-flex shrink-0 items-center gap-1 text-xxs font-medium whitespace-nowrap text-amber',
          className,
        )}
      >
        <TriangleAlert size={12} aria-hidden />
        {PROVIDER_FAILING_TEXT}
      </span>
    </Tooltip>
  )
}
