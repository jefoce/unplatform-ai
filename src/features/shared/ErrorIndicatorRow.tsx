'use client'

import { isNil } from 'lodash-es'

import { toolFriendlyError } from '@/core/tools/tool-errors'

import { ErrorDetailsPopover } from './ErrorDetailsPopover'

interface ErrorIndicatorRowProps {
  message: string
}

function errorTextOf(message: string): string {
  const friendly = toolFriendlyError(message)

  if (isNil(friendly)) {
    return message
  }

  if (isNil(friendly.hint)) {
    return friendly.title
  }

  return `${friendly.title} ${friendly.hint}`
}

/**
 * One error row with a readable message.
 * Raw provider text opens under Details.
 */
export function ErrorIndicatorRow(props: ErrorIndicatorRowProps) {
  const { message } = props
  const friendly = toolFriendlyError(message)

  return (
    <div data-error-indicator-row className="flex items-start justify-between gap-2 px-2 py-1.5">
      <p className="min-w-0 text-xs wrap-break-word text-fg">{errorTextOf(message)}</p>
      {!isNil(friendly) && (
        <ErrorDetailsPopover
          error={friendly}
          className="h-6 shrink-0 rounded-control px-2 text-xxs"
        />
      )}
    </div>
  )
}
