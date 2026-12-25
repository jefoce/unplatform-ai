'use client'

import { isNil } from 'lodash-es'
import { Undo2 } from 'lucide-react'

import type { RecordKind } from '@/core/feed/grid-item'
import type { EditStack } from '@/core/schemas/edit-stack'
import { Button } from '@/ui/Button'

import { resettableRootId, resetToOriginal } from '../actions/reset-original'

interface ResetOriginalButtonProps {
  recordKind: RecordKind
  stack: EditStack
}

/**
 * Shows the original again. Hidden while it already is on show.
 */
export function ResetOriginalButton(props: ResetOriginalButtonProps) {
  const { recordKind, stack } = props

  const handleReset = (): void => {
    void resetToOriginal({ recordKind, stack })
  }

  if (isNil(resettableRootId(stack))) {
    return null
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-6 px-2 text-xxs"
      data-reset-original
      onClick={handleReset}
    >
      <Undo2 size={12} aria-hidden />
      Reset to original
    </Button>
  )
}
