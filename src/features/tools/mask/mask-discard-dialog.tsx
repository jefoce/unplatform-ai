'use client'

import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

interface MaskDiscardDialogProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onKeepEditing: () => void
  onDiscard: () => void
}

/**
 * Confirmation shown when cancelling a mask editor with unsaved paint.
 */
export function MaskDiscardDialog(props: MaskDiscardDialogProps) {
  const { isOpen } = props

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onKeepEditing()
    }
  }

  return (
    <Modal
      open={isOpen}
      onOpenChange={handleOpenChange}
      label="Discard changes?"
      className="w-90 p-4"
    >
      <div data-mask-discard className="flex flex-col gap-3">
        <p className="text-sm font-medium text-fg">Discard changes?</p>
        <p className="text-xs text-fg-3">Your mask edits since opening will be lost.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={props.onKeepEditing}>
            Keep editing
          </Button>
          <Button variant="danger" size="sm" onClick={props.onDiscard}>
            Discard
          </Button>
        </div>
      </div>
    </Modal>
  )
}
