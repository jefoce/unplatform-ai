'use client'

import { useRef } from 'react'
import { Copy } from 'lucide-react'

import {
  FILE_STORAGE_PATH,
  KEYCHAIN_FILE_COMPARE_FILE_BODY,
  KEYCHAIN_FILE_COMPARE_FILE_TITLE,
  KEYCHAIN_FILE_COMPARE_SYSTEM_BODY,
  KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE,
  KEYCHAIN_FILE_CONFIRM_LINE,
  KEYCHAIN_FILE_CONFIRM_TITLE,
  KEYCHAIN_FILE_MOVE_WARNING,
  KEYCHAIN_FILE_PATH_COPIED,
  KEYCHAIN_FILE_PATH_COPY_LABEL,
  KEYCHAIN_KEEP_KEYCHAIN_LABEL,
  KEYCHAIN_USE_FILE_CONFIRM_LABEL,
} from '@/core/keychain-copy'
import { copyText } from '@/lib/notify'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

interface FileStorageWarningModalProps {
  open: boolean
  isKeychainMove: boolean
  onOpenChange: (isOpen: boolean) => void
  onKeepKeychain: () => void
  onUseFile: () => void
}

/**
 * Compares the keychain with plain file storage before a switch.
 */
export function FileStorageWarningModal(props: FileStorageWarningModalProps) {
  const keepRef = useRef<HTMLButtonElement>(null)

  const handleCopyPath = () => {
    void copyText(FILE_STORAGE_PATH, KEYCHAIN_FILE_PATH_COPIED)
  }

  const handleOpenAutoFocus = (event: Event) => {
    event.preventDefault()
    keepRef.current?.focus()
  }

  return (
    <Modal
      open={props.open}
      onOpenChange={props.onOpenChange}
      label={KEYCHAIN_FILE_CONFIRM_TITLE}
      onOpenAutoFocus={handleOpenAutoFocus}
      className="w-[min(520px,92vw)] p-5"
    >
      <div className="space-y-4">
        <h2 className="pr-8 text-sm font-semibold text-fg">{KEYCHAIN_FILE_CONFIRM_TITLE}</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1 rounded-control border border-line bg-surface-2 px-3 py-2">
            <p className="text-xs font-semibold text-fg">{KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE}</p>
            <p className="text-xs text-fg-2">{KEYCHAIN_FILE_COMPARE_SYSTEM_BODY}</p>
          </div>
          <div className="space-y-1 rounded-control border border-line bg-surface-2 px-3 py-2">
            <p className="text-xs font-semibold text-fg">{KEYCHAIN_FILE_COMPARE_FILE_TITLE}</p>
            <p className="text-xs text-fg-2">{KEYCHAIN_FILE_COMPARE_FILE_BODY}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-control border border-line bg-surface-2 py-1 pr-1 pl-3">
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-2">
            {FILE_STORAGE_PATH}
          </span>
          <Button
            size="sm"
            variant="ghost"
            aria-label={KEYCHAIN_FILE_PATH_COPY_LABEL}
            onClick={handleCopyPath}
            className="w-8 shrink-0 px-0"
          >
            <Copy size={14} aria-hidden />
          </Button>
        </div>
        <p className="text-xs text-fg-2">{KEYCHAIN_FILE_CONFIRM_LINE}</p>
        {props.isKeychainMove && <p className="text-xs text-fg-2">{KEYCHAIN_FILE_MOVE_WARNING}</p>}
        <div className="flex justify-end gap-2">
          <Button ref={keepRef} autoFocus size="sm" variant="soft" onClick={props.onKeepKeychain}>
            {KEYCHAIN_KEEP_KEYCHAIN_LABEL}
          </Button>
          <Button size="sm" variant="danger" onClick={props.onUseFile}>
            {KEYCHAIN_USE_FILE_CONFIRM_LABEL}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
