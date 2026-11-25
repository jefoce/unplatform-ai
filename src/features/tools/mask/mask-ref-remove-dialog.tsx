'use client'

import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

interface MaskRefRemoveDialogProps {
  isOpen: boolean
  areaCount: number
  onOpenChange: (isOpen: boolean) => void
  onCancel: () => void
  onConfirm: () => void
}

/**
 * Confirms removing a reference together with its areas.
 */
export function MaskRefRemoveDialog(props: MaskRefRemoveDialogProps) {
  const { isOpen, areaCount } = props

  return (
    <Modal
      open={isOpen}
      onOpenChange={props.onOpenChange}
      label="Remove reference"
      className="w-100"
    >
      <div className="p-5">
        <h2 className="text-sm font-semibold text-fg">Remove reference</h2>
        <p className="mt-2 text-sm text-fg-2">
          {`Remove this reference and its ${String(areaCount)} areas?`}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button size="footer" variant="soft" onClick={props.onCancel}>
            Cancel
          </Button>
          <Button size="footer" variant="danger" onClick={props.onConfirm}>
            Remove
          </Button>
        </div>
      </div>
    </Modal>
  )
}
