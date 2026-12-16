'use client'

import { isNil } from 'lodash-es'

import { ToolRunFailure } from '@/features/shared/ToolRunFailure'

interface PanelToolCardErrorProps {
  message: string | null
}

/**
 * Error indicator in the bottom-right corner of a panel tool card.
 */
export function PanelToolCardError(props: PanelToolCardErrorProps) {
  if (isNil(props.message)) {
    return null
  }

  return (
    <span className="absolute right-3 bottom-2">
      <ToolRunFailure message={props.message} className="ml-0" />
    </span>
  )
}
