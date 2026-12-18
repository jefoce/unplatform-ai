'use client'

import { isNil, isString } from 'lodash-es'

import type { FriendlyError } from '@/core/provider-errors/types'
import { toolFriendlyError } from '@/core/tools/tool-errors'
import { errorTextOf } from '@/lib/submit-error'

import { ErrorDetailsPopover } from './ErrorDetailsPopover'

export type ErrorIndicatorMessage = string | FriendlyError

interface ErrorIndicatorRowProps {
  message: ErrorIndicatorMessage
}

function rowError(message: ErrorIndicatorMessage): FriendlyError | null {
  if (!isString(message)) {
    return message
  }

  return toolFriendlyError(message)
}

function rowText(message: ErrorIndicatorMessage, friendly: FriendlyError | null): string {
  if (!isString(message)) {
    return errorTextOf(message)
  }

  if (isNil(friendly)) {
    return message
  }

  return errorTextOf(friendly)
}

/**
 * One error row with a readable message.
 * Raw provider text opens under Details.
 */
export function ErrorIndicatorRow(props: ErrorIndicatorRowProps) {
  const { message } = props
  const friendly = rowError(message)

  return (
    <div data-error-indicator-row className="flex items-start justify-between gap-2 px-2 py-1.5">
      <p className="min-w-0 text-xs wrap-break-word text-fg">{rowText(message, friendly)}</p>
      {!isNil(friendly) && (
        <ErrorDetailsPopover
          error={friendly}
          className="h-6 shrink-0 rounded-control px-2 text-xxs"
        />
      )}
    </div>
  )
}
