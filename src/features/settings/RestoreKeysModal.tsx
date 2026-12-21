'use client'

import { isEmpty, isNil } from 'lodash-es'

import {
  KEYCHAIN_NOT_NOW_LABEL,
  KEYCHAIN_RESTORE_BODY,
  KEYCHAIN_RESTORE_LABEL,
  keychainRestoreTitle,
} from '@/core/keychain-copy'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

import { KeychainEntryList } from './KeychainEntryList'
import { useRestoreKeysPrompt } from './use-restore-keys-prompt'
import { useSecrets } from './use-secrets'

/** Offers to restore keys already saved in the OS keychain. */
export function RestoreKeysModal() {
  const { status } = useSecrets()
  const prompt = status?.prompt ?? null
  const isRestore = prompt?.kind === 'restore'

  const { isRunning, pendingAction, handleRestore, handleNotNow, handleOpenChange } =
    useRestoreKeysPrompt()

  if (!isRestore || isNil(prompt)) {
    return null
  }

  let os = prompt.os

  if (isEmpty(os)) {
    os = status?.os ?? ''
  }

  const title = keychainRestoreTitle(os)

  return (
    <Modal
      open={isRestore}
      onOpenChange={handleOpenChange}
      label={title}
      className="w-[min(520px,92vw)] p-5"
    >
      <div className="space-y-4">
        <h2 className="pr-8 text-sm font-semibold text-fg">{title}</h2>
        <p className="text-xs text-fg-2">{KEYCHAIN_RESTORE_BODY}</p>
        <KeychainEntryList names={prompt.names} />
        <div className="flex justify-end gap-2 pt-1">
          <Button size="sm" variant="soft" disabled={isRunning} onClick={handleNotNow}>
            {KEYCHAIN_NOT_NOW_LABEL}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={pendingAction === 'restore'}
            disabled={isRunning && pendingAction !== 'restore'}
            onClick={handleRestore}
          >
            {KEYCHAIN_RESTORE_LABEL}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
