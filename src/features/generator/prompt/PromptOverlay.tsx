'use client'

import type { ValidationIssue } from '@/core/validation/common'
import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'

import { PromptErrorSlot } from './PromptErrorSlot'
import { PromptWarnings } from './PromptWarnings'

interface PromptOverlayProps {
  warnings: ValidationIssue[]
  error: ErrorIndicatorMessage | undefined
}

/**
 * Bottom-right warning and error chips overlaid on the inline prompt field.
 */
export function PromptOverlay(props: PromptOverlayProps) {
  return (
    <div
      data-prompt-overlay
      className="pointer-events-none absolute right-1 bottom-1 z-10 flex max-w-[70%] items-center gap-1"
    >
      <PromptWarnings
        warnings={props.warnings}
        size="sm"
        className="pointer-events-auto relative ml-0 max-w-full"
      />
      <PromptErrorSlot error={props.error} className="pointer-events-auto" />
    </div>
  )
}
