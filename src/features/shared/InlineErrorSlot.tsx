'use client'

import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

import { ErrorIndicator } from './ErrorIndicator'

interface InlineErrorSlotProps {
  message: string | null
  fallback?: string
  className?: string
}

/**
 * One fixed-height footer line for tool errors and hints.
 * Errors use the shared indicator and hints keep the ellipsized fallback.
 */
export function InlineErrorSlot(props: InlineErrorSlotProps) {
  const { message, fallback, className } = props

  return (
    <div data-tool-error-slot className={cn('flex h-7 min-w-0 flex-1 items-center', className)}>
      {!isNil(message) && <ErrorIndicator messages={[message]} className="ml-0" />}
      {isNil(message) && !isNil(fallback) && (
        <Tooltip content={null}>
          <span className="block min-w-0 truncate text-xs text-fg-3">{fallback}</span>
        </Tooltip>
      )}
    </div>
  )
}
