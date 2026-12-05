'use client'

import { isNil } from 'lodash-es'

interface ToolRunFailureProps {
  message: string | null
}

/**
 * Error text above the tool row. The row keeps one primary action.
 */
export function ToolRunFailure(props: ToolRunFailureProps) {
  const { message } = props

  if (isNil(message)) {
    return null
  }

  return (
    <p data-tool-run-error className="text-xs text-danger">
      {message}
    </p>
  )
}
