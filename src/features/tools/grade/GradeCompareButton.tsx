'use client'

import { Button } from '@/ui/Button'

interface GradeCompareButtonProps {
  isComparing: boolean
  onStart: () => void
  onEnd: () => void
}

/**
 * Shows the original while it is held, like the backslash key.
 */
export function GradeCompareButton(props: GradeCompareButtonProps) {
  return (
    <Button
      variant="soft"
      size="sm"
      aria-pressed={props.isComparing}
      data-grade-compare
      onPointerDown={props.onStart}
      onPointerUp={props.onEnd}
      onPointerLeave={props.onEnd}
      onPointerCancel={props.onEnd}
    >
      Hold to compare
    </Button>
  )
}
