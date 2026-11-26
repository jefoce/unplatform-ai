'use client'

import { isNil } from 'lodash-es'

import { Button } from './Button'
import type { ConfirmActionOptions } from './confirm-types'
import { Modal } from './Modal'

interface ConfirmDialogProps {
  options: ConfirmActionOptions | null
  onResolve: (value: boolean) => void
}

/**
 * In-app replacement for a native confirm. Cancel takes focus and Escape
 * means cancel, so a stray keystroke never runs the action.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { options } = props
  const isOpen = !isNil(options)
  const tone = options?.tone ?? 'default'
  const confirmVariant = tone === 'danger' ? 'danger' : 'primary'

  const handleOpenChange = (isNextOpen: boolean) => {
    if (!isNextOpen) {
      props.onResolve(false)
    }
  }

  const handleCancel = () => {
    props.onResolve(false)
  }

  const handleConfirm = () => {
    props.onResolve(true)
  }

  return (
    <Modal
      open={isOpen}
      onOpenChange={handleOpenChange}
      label={options?.title ?? ''}
      className="w-100"
    >
      {!isNil(options) && (
        <div className="p-5">
          <h2 className="text-sm font-semibold text-fg">{options.title}</h2>
          {!isNil(options.message) && <p className="mt-2 text-sm text-fg-2">{options.message}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button size="footer" variant="soft" autoFocus onClick={handleCancel}>
              {options.cancelLabel}
            </Button>
            <Button size="footer" variant={confirmVariant} onClick={handleConfirm}>
              {options.confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
