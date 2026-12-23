'use client'

import { isEmpty, isString } from 'lodash-es'
import { TriangleAlert } from 'lucide-react'

import { isNonEmptyString } from '@/core/guards'
import { cn } from '@/lib/cn'
import { Chip, type ChipSize } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { WARNING_SURFACE_CLASSES } from '@/ui/warning-surface'

import { type ErrorIndicatorMessage, ErrorIndicatorRow } from './ErrorIndicatorRow'

interface ErrorIndicatorProps {
  messages: readonly ErrorIndicatorMessage[]
  className?: string
  size?: ChipSize
}

function messageKey(message: ErrorIndicatorMessage, index: number): string {
  if (isString(message)) {
    return `${message}-${String(index)}`
  }

  return `${message.raw}-${String(index)}`
}

function isShown(message: ErrorIndicatorMessage): boolean {
  if (isString(message)) {
    return isNonEmptyString(message)
  }

  return isNonEmptyString(message.title) || isNonEmptyString(message.hint)
}

/**
 * Error counter chip with a popover listing each failure.
 * Matches the prompt warning indicator and hides when there are no errors.
 */
export function ErrorIndicator(props: ErrorIndicatorProps) {
  const { size = 'sm' } = props
  const errors = props.messages.filter(isShown)

  if (isEmpty(errors)) {
    return null
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip
          variant="warning"
          size={size}
          aria-label={`${String(errors.length)} errors`}
          data-error-indicator
          className={cn('ml-auto', props.className)}
        >
          <TriangleAlert size={14} aria-hidden />
          {errors.length}
        </Chip>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className={cn('w-80 space-y-0.5 p-1', WARNING_SURFACE_CLASSES)}
      >
        {errors.map((message, index) => {
          return <ErrorIndicatorRow key={messageKey(message, index)} message={message} />
        })}
      </PopoverContent>
    </Popover>
  )
}
