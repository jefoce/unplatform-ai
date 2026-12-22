'use client'

import { Button } from './Button'

interface ModalActionsProps {
  confirmLabel: string
  disabled?: boolean
  onCancel: () => void
  onConfirm: () => void
}

/** Cancel and the main action at the bottom of a window. */
export function ModalActions(props: ModalActionsProps) {
  return (
    <div className="flex justify-end gap-2">
      <Button size="sm" variant="ghost" onClick={props.onCancel}>
        Cancel
      </Button>
      <Button size="sm" variant="primary" disabled={props.disabled} onClick={props.onConfirm}>
        {props.confirmLabel}
      </Button>
    </div>
  )
}
