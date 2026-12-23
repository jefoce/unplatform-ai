'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { Button } from './Button'
import type { ConfirmActionOptions } from './confirm-types'
import { Modal } from './Modal'

interface ConfirmDialogProps {
  options: ConfirmActionOptions | null
  onResolve: (value: boolean) => void
}

interface ConfirmLayout {
  modalClass: string
  bodyClass: string
  messageClass: string
  actionsClass: string
}

const LAYOUTS = {
  default: {
    modalClass: 'w-100',
    bodyClass: 'p-5',
    messageClass: 'mt-2 text-sm text-fg-2',
    actionsClass: 'mt-5 flex justify-end gap-2',
  },
  compact: {
    modalClass: 'w-[min(360px,90vw)] p-5',
    bodyClass: '',
    messageClass: 'mt-1 text-sm text-fg-2',
    actionsClass: 'mt-4 flex justify-end gap-2',
  },
} satisfies Record<'default' | 'compact', ConfirmLayout>

function layoutOf(options: ConfirmActionOptions | null): ConfirmLayout {
  if (options?.isCompact === true) {
    return LAYOUTS.compact
  }

  return LAYOUTS.default
}

function variantOf(options: ConfirmActionOptions | null): 'danger' | 'primary' {
  if (options?.tone === 'danger') {
    return 'danger'
  }

  return 'primary'
}

function labelOf(options: ConfirmActionOptions | null): string {
  if (isNil(options)) {
    return ''
  }

  if (!isNil(options.label)) {
    return options.label
  }

  return options.title
}

/**
 * In-app replacement for a native confirm. Cancel takes focus and Escape
 * means cancel, so a stray keystroke never runs the action.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { options } = props
  const [isRunning, setIsRunning] = useState(false)
  const isOpen = !isNil(options)
  const confirmVariant = variantOf(options)
  const layout = layoutOf(options)
  const dialogLabel = labelOf(options)

  const handleOpenChange = (isNextOpen: boolean) => {
    if (!isNextOpen) {
      props.onResolve(false)
    }
  }

  const handleCancel = () => {
    props.onResolve(false)
  }

  const handleConfirm = async () => {
    if (isNil(options) || isRunning) {
      return
    }

    if (isNil(options.onConfirm)) {
      props.onResolve(true)

      return
    }

    setIsRunning(true)

    try {
      const isConfirmed = await options.onConfirm()

      if (isConfirmed) {
        props.onResolve(true)
      }
    } finally {
      setIsRunning(false)
    }
  }

  return (
    <Modal
      open={isOpen}
      onOpenChange={handleOpenChange}
      label={dialogLabel}
      keepPanels={options?.keepPanels === true}
      className={layout.modalClass}
    >
      {!isNil(options) && (
        <div className={layout.bodyClass}>
          <h2 className="text-sm font-semibold text-fg">{options.title}</h2>
          {!isNil(options.message) && <p className={layout.messageClass}>{options.message}</p>}
          <div className={layout.actionsClass}>
            <Button size="footer" variant="soft" autoFocus onClick={handleCancel}>
              {options.cancelLabel}
            </Button>
            <Button
              size="footer"
              variant={confirmVariant}
              loading={isRunning}
              onClick={handleConfirm}
            >
              {options.confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
