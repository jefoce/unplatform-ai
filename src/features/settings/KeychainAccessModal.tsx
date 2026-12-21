'use client'

import { isEmpty, isNil } from 'lodash-es'

import {
  KEYCHAIN_CONTINUE_LABEL,
  KEYCHAIN_NOT_NOW_LABEL,
  KEYCHAIN_OS_DIALOG_LABEL,
  KEYCHAIN_README_LINK_LABEL,
  KEYCHAIN_README_URL,
  KEYCHAIN_USE_FILE_LABEL,
  KEYCHAIN_WHERE_LABEL,
  KEYCHAIN_WHY,
} from '@/core/keychain-copy'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

import { KeychainEntryList } from './KeychainEntryList'
import { KeychainOsDialogHint } from './KeychainOsDialogHint'
import { ProviderLinkButton } from './ProviderLinkButton'
import { type KeychainPromptAction, useKeychainAccessPrompt } from './use-keychain-access-prompt'
import { useSecrets } from './use-secrets'

const README_LINK = { label: KEYCHAIN_README_LINK_LABEL, url: KEYCHAIN_README_URL }

interface PromptActionDisabledParams {
  isRunning: boolean
  pendingAction: KeychainPromptAction | null
  action: KeychainPromptAction
}

function isPromptActionDisabled(params: PromptActionDisabledParams): boolean {
  const { isRunning, pendingAction, action } = params

  if (!isRunning) {
    return false
  }

  return pendingAction !== action
}

function promptOs(promptOsValue: string, fallbackOs: string): string {
  if (isEmpty(promptOsValue)) {
    return fallbackOs
  }

  return promptOsValue
}

/** Explains why the OS keychain dialog appears before the app reads keys. */
export function KeychainAccessModal() {
  const { status } = useSecrets()
  const prompt = status?.prompt ?? null
  const isExplain = prompt?.kind === 'explain'

  const {
    isRunning,
    pendingAction,
    handleContinue,
    handleNotNow,
    handleUseFile,
    handleOpenChange,
  } = useKeychainAccessPrompt()

  if (!isExplain || isNil(prompt)) {
    return null
  }

  const os = promptOs(prompt.os, status?.os ?? '')

  return (
    <Modal
      open={isExplain}
      onOpenChange={handleOpenChange}
      label="Keychain access"
      className="w-[min(520px,92vw)] p-5"
    >
      <div className="space-y-4">
        <h2 className="pr-8 text-sm font-semibold text-fg">Keychain access</h2>
        <p className="text-xs text-fg-2">
          <strong className="font-semibold text-fg">Why:</strong> {KEYCHAIN_WHY}
        </p>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-fg">{KEYCHAIN_WHERE_LABEL}</p>
          <KeychainEntryList names={prompt.names} />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-fg">{KEYCHAIN_OS_DIALOG_LABEL}</p>
          <KeychainOsDialogHint os={os} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <ProviderLinkButton link={README_LINK} />
          <div className="flex gap-2">
            <Button size="sm" variant="soft" disabled={isRunning} onClick={handleNotNow}>
              {KEYCHAIN_NOT_NOW_LABEL}
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={pendingAction === 'file'}
              disabled={isPromptActionDisabled({ isRunning, pendingAction, action: 'file' })}
              onClick={handleUseFile}
            >
              {KEYCHAIN_USE_FILE_LABEL}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={pendingAction === 'continue'}
              disabled={isPromptActionDisabled({ isRunning, pendingAction, action: 'continue' })}
              onClick={handleContinue}
            >
              {KEYCHAIN_CONTINUE_LABEL}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
