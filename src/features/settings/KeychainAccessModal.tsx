'use client'

import { isNil } from 'lodash-es'

import { KeychainDeniedModal } from './KeychainDeniedModal'
import { KeychainExplainModal } from './KeychainExplainModal'
import { useKeychainAccessPrompt } from './use-keychain-access-prompt'
import { useSecrets } from './use-secrets'

export function KeychainAccessModal() {
  const { status } = useSecrets()
  const prompt = status?.prompt ?? null
  const isExplain = prompt?.kind === 'explain' && !isNil(prompt)
  const actions = useKeychainAccessPrompt({ status })

  if (actions.isDenied) {
    return (
      <KeychainDeniedModal
        isRetrying={actions.isRetrying}
        isFileRunning={actions.pendingAction === 'file'}
        onOpenChange={actions.handleOpenChange}
        onRetry={actions.handleRetry}
        onUseFile={actions.handleUseFile}
      />
    )
  }

  if (!isExplain || actions.isDismissedReading) {
    return null
  }

  return (
    <KeychainExplainModal
      prompt={prompt}
      fallbackOs={status?.os ?? ''}
      isWaiting={actions.isWaiting}
      isRunning={actions.isRunning}
      pendingAction={actions.pendingAction}
      onOpenChange={actions.handleOpenChange}
      onContinue={actions.handleContinue}
      onNotNow={actions.handleNotNow}
      onUseFile={actions.handleUseFile}
    />
  )
}
