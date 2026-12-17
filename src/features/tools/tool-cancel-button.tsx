'use client'

import { Button } from '@/ui/Button'

interface ToolCancelButtonProps {
  label: string
  isDisabled?: boolean
  onCancel: () => void
}

/**
 * Fixed-width ghost button so Cancel and Close keep the footer steady.
 */
export function ToolCancelButton(props: ToolCancelButtonProps) {
  const { label } = props

  return (
    <Button
      size="md"
      variant="soft"
      className="w-20 tabular-nums"
      data-tool-cancel
      disabled={props.isDisabled}
      onClick={props.onCancel}
    >
      {label}
    </Button>
  )
}
