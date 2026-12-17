'use client'

import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

interface DeleteUploadDialogProps {
  isOpen: boolean
  isDeleting: boolean
  onOpenChange: (isOpen: boolean) => void
  onCancel: () => void
  onConfirm: () => void
}

/** Confirmation dialog for deleting an upload. */
export function DeleteUploadDialog(props: DeleteUploadDialogProps) {
  const { isOpen, isDeleting } = props

  return (
    <Modal
      open={isOpen}
      onOpenChange={props.onOpenChange}
      label="Delete upload?"
      className="w-[min(360px,90vw)] p-5"
    >
      <h2 className="text-sm font-semibold text-fg">Delete upload?</h2>
      <p className="mt-1 text-sm text-fg-2">
        Removes the app copy. Linked files keep the original on disk.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button size="footer" variant="soft" onClick={props.onCancel}>
          Cancel
        </Button>
        <Button size="footer" variant="danger" loading={isDeleting} onClick={props.onConfirm}>
          Delete
        </Button>
      </div>
    </Modal>
  )
}
