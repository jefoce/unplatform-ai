'use client'

import { Button } from './Button'

interface ModalActionsProps {
  confirmLabel: string
  disabled?: boolean

  /** The main action runs. Its label stays, and a second click does nothing. */
  loading?: boolean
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
      <Button
        size="sm"
        variant="primary"
        disabled={props.disabled}
        loading={props.loading}
        onClick={props.onConfirm}
      >
        {props.confirmLabel}
      </Button>
    </div>
  )
}
