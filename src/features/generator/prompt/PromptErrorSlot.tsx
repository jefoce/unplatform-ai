'use client'

import { isNil } from 'lodash-es'

import { ErrorIndicator } from '@/features/shared/ErrorIndicator'
import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'
import { cn } from '@/lib/cn'

interface PromptErrorSlotProps {
  error?: ErrorIndicatorMessage
  className?: string
}

/**
 * Generation error chip docked at the bottom-right of a prompt field.
 */
export function PromptErrorSlot(props: PromptErrorSlotProps) {
  const { error, className } = props

  if (isNil(error)) {
    return null
  }

  return (
    <span data-prompt-error className={cn('inline-flex shrink-0', className)}>
      <ErrorIndicator messages={[error]} className="ml-0" />
    </span>
  )
}
