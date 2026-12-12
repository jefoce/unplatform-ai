'use client'

import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

interface InlineErrorSlotProps {
  message: string | null
  fallback?: string
  className?: string
}

/**
 * One fixed-height footer line for tool errors and hints.
 * Long text ellipsizes with the full text in the tooltip, so bars never change height.
 */
export function InlineErrorSlot(props: InlineErrorSlotProps) {
  const { message, fallback, className } = props
  const isError = !isNil(message)
  const text = message ?? fallback ?? null
  const tooltip = isError ? text : null
  const isErrorFlag = isError ? true : undefined
  const role = isError ? 'alert' : undefined
  const tone = isError ? 'text-danger' : 'text-fg-3'

  return (
    <div data-tool-error-slot className={cn('flex h-5 min-w-0 flex-1 items-center', className)}>
      {!isNil(text) && (
        <Tooltip content={tooltip}>
          <span
            data-tool-error={isErrorFlag}
            role={role}
            className={cn('block min-w-0 truncate text-xs', tone)}
          >
            {text}
          </span>
        </Tooltip>
      )}
    </div>
  )
}
