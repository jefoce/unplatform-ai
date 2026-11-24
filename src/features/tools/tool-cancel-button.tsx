'use client'

import { Button } from '@/ui/Button'

interface ToolCancelButtonProps {
  label: string
  onCancel: () => void
}

/**
 * Fixed-width ghost button so Cancel and Close keep the footer steady.
 */
export function ToolCancelButton(props: ToolCancelButtonProps) {
  const { label } = props

  return (
    <Button
      size="footer"
      variant="soft"
      className="w-20 tabular-nums"
      data-tool-cancel
      onClick={props.onCancel}
    >
      {label}
    </Button>
  )
}
