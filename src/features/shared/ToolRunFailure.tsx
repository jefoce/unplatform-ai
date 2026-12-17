'use client'

import { isNil } from 'lodash-es'

import { ErrorIndicator } from './ErrorIndicator'

interface ToolRunFailureProps {
  message: string | null
  className?: string
}

/**
 * Error indicator for a failed tool run.
 * The row keeps one primary action.
 */
export function ToolRunFailure(props: ToolRunFailureProps) {
  const { message } = props

  if (isNil(message)) {
    return null
  }

  return <ErrorIndicator messages={[message]} className={props.className} />
}
