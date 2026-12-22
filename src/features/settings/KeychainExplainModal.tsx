'use client'

import { isEmpty } from 'lodash-es'

import {
  KEYCHAIN_CONTINUE_LABEL,
  KEYCHAIN_NOT_NOW_LABEL,
  KEYCHAIN_OS_DIALOG_LABEL,
  KEYCHAIN_README_LINK_LABEL,
  KEYCHAIN_README_URL,
  KEYCHAIN_USE_FILE_LABEL,
  KEYCHAIN_WAITING_MESSAGE,
  KEYCHAIN_WHERE_LABEL,
  KEYCHAIN_WHY,
} from '@/core/keychain-copy'
import type { SecretPrompt } from '@/core/secrets/keychain-access'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

import { KeychainEntryList } from './KeychainEntryList'
import { KeychainOsDialogHint } from './KeychainOsDialogHint'
import { ProviderLinkButton } from './ProviderLinkButton'
import type { KeychainPromptAction } from './use-keychain-access-prompt'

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

interface KeychainExplainModalProps {
  prompt: SecretPrompt
  fallbackOs: string
  isWaiting: boolean
  isRunning: boolean
  pendingAction: KeychainPromptAction | null
  onOpenChange: (isOpen: boolean) => void
  onContinue: () => void
  onNotNow: () => void
  onUseFile: () => void
}

/**
 * Explains the OS keychain dialog before the app reads stored keys.
 */
export function KeychainExplainModal(props: KeychainExplainModalProps) {
  const { prompt, isWaiting, isRunning, pendingAction } = props
  const os = promptOs(prompt.os, props.fallbackOs)

  return (
    <Modal
      open
      onOpenChange={props.onOpenChange}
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
        {isWaiting && <p className="text-xs text-fg-2">{KEYCHAIN_WAITING_MESSAGE}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <ProviderLinkButton link={README_LINK} />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="soft"
              disabled={pendingAction === 'not-now'}
              onClick={props.onNotNow}
            >
              {KEYCHAIN_NOT_NOW_LABEL}
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={pendingAction === 'file'}
              disabled={
                isWaiting || isPromptActionDisabled({ isRunning, pendingAction, action: 'file' })
              }
              onClick={props.onUseFile}
            >
              {KEYCHAIN_USE_FILE_LABEL}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={isWaiting || pendingAction === 'continue'}
              disabled={
                isWaiting ||
                isPromptActionDisabled({ isRunning, pendingAction, action: 'continue' })
              }
              onClick={props.onContinue}
            >
              {KEYCHAIN_CONTINUE_LABEL}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
