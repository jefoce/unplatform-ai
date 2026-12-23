'use client'

import {
  KEYCHAIN_DENIED_BODY,
  KEYCHAIN_DENIED_TITLE,
  KEYCHAIN_TRY_AGAIN_LABEL,
  KEYCHAIN_USE_FILE_LABEL,
} from '@/core/keychain-copy'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

interface KeychainDeniedModalProps {
  isRetrying: boolean
  isFileRunning: boolean
  onOpenChange: (isOpen: boolean) => void
  onRetry: () => void
  onUseFile: () => void
}

export function KeychainDeniedModal(props: KeychainDeniedModalProps) {
  return (
    <Modal
      open
      onOpenChange={props.onOpenChange}
      label="Keychain access"
      className="w-[min(520px,92vw)] p-5"
    >
      <div className="space-y-4">
        <h2 className="pr-8 text-sm font-semibold text-fg">{KEYCHAIN_DENIED_TITLE}</h2>
        <p className="text-xs text-fg-2">{KEYCHAIN_DENIED_BODY}</p>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" loading={props.isRetrying} onClick={props.onRetry}>
            {KEYCHAIN_TRY_AGAIN_LABEL}
          </Button>
          <Button size="sm" variant="soft" loading={props.isFileRunning} onClick={props.onUseFile}>
            {KEYCHAIN_USE_FILE_LABEL}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
