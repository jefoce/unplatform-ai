'use client'

import { isNil } from 'lodash-es'

import {
  KEYCHAIN_NOT_NOW_LABEL,
  KEYCHAIN_RESTORE_BODY,
  KEYCHAIN_RESTORE_LABEL,
  KEYCHAIN_WAITING_MESSAGE,
  keychainRestoreTitle,
} from '@/core/keychain-copy'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

import { KeychainEntryList } from './KeychainEntryList'
import { useRestoreKeysPrompt } from './use-restore-keys-prompt'
import { useSecrets } from './use-secrets'

interface RestoreActionParams {
  isRunning: boolean
  pendingAction: string | null
  action: string
}

function isRestoreRunning(props: RestoreActionParams): boolean {
  return props.isRunning && props.pendingAction !== props.action
}

export function RestoreKeysModal() {
  const { status } = useSecrets()
  const prompt = status?.prompt ?? null
  const actions = useRestoreKeysPrompt({ status })

  if (isNil(prompt) || prompt.kind !== 'restore' || actions.isDismissedReading) {
    return null
  }

  return (
    <Modal
      open
      onOpenChange={actions.handleOpenChange}
      label="Restore keys"
      className="w-[min(520px,92vw)] p-5"
    >
      <div className="space-y-4">
        <h2 className="pr-8 text-sm font-semibold text-fg">{keychainRestoreTitle(prompt.os)}</h2>
        <p className="text-xs text-fg-2">{KEYCHAIN_RESTORE_BODY}</p>
        <div className="space-y-1.5">
          <KeychainEntryList names={prompt.names} />
        </div>
        {actions.isWaiting && <p className="text-xs text-fg-2">{KEYCHAIN_WAITING_MESSAGE}</p>}
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="soft"
            disabled={isRestoreRunning({
              isRunning: actions.isRunning,
              pendingAction: actions.pendingAction,
              action: 'not-now',
            })}
            onClick={actions.handleNotNow}
          >
            {KEYCHAIN_NOT_NOW_LABEL}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={actions.isWaiting}
            disabled={
              actions.isWaiting ||
              isRestoreRunning({
                isRunning: actions.isRunning,
                pendingAction: actions.pendingAction,
                action: 'restore',
              })
            }
            onClick={actions.handleRestore}
          >
            {KEYCHAIN_RESTORE_LABEL}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
