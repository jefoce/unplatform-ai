'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import {
  KEYCHAIN_EMPTY_FILE_TOAST,
  KEYCHAIN_MOVED_TOAST,
  KEYCHAIN_NOT_NOW_WARNING,
  KEYCHAIN_PROMPT_ERROR,
  KEYCHAIN_READ_ERROR,
  KEYCHAIN_SWITCH_ERROR,
} from '@/core/keychain-copy'
import type { SecretPrompt } from '@/core/secrets/keychain-access'
import type { SecretStatus } from '@/core/types'
import { resolveSecretAccess, retrySecrets } from '@/lib/api/settings'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

import { type SwitchToFileOutcome, switchToFileWithFallback } from './switch-file-storage'

export type KeychainPromptAction = 'continue' | 'not-now' | 'file'

function errorFallback(kind: KeychainPromptAction): string {
  if (kind === 'continue') {
    return KEYCHAIN_READ_ERROR
  }

  if (kind === 'file') {
    return KEYCHAIN_SWITCH_ERROR
  }

  return KEYCHAIN_PROMPT_ERROR
}

function promptKeyOf(prompt: SecretPrompt | null): string | null {
  if (isNil(prompt)) {
    return null
  }

  return `${prompt.kind}:${prompt.os}:${prompt.names.join(',')}`
}

interface WaitingParams {
  isDismissedReading: boolean
  isReading: boolean
  pendingAction: KeychainPromptAction | null
}

function isWaitingOf(params: WaitingParams): boolean {
  if (params.isDismissedReading) {
    return false
  }

  return params.isReading || params.pendingAction === 'continue'
}

interface DeniedParams {
  isDeniedStatus: boolean
  hasRequestedRead: boolean
  prompt: SecretPrompt | null
  isDeniedDismissed: boolean
}

function isDeniedOf(params: DeniedParams): boolean {
  if (!params.isDeniedStatus || !params.hasRequestedRead || params.isDeniedDismissed) {
    return false
  }

  return isNil(params.prompt)
}

interface DismissState {
  isReading: boolean
  pendingAction: KeychainPromptAction | null
  dismissedKey: string | null
  promptKey: string | null
}

function isDismissedReadingOf(state: DismissState): boolean {
  if (isNil(state.promptKey) || state.dismissedKey !== state.promptKey) {
    return false
  }

  return state.isReading || state.pendingAction === 'continue'
}

type NotNowMode = 'waiting' | 'denied' | 'server'

function notNowMode(isWaiting: boolean, isDenied: boolean): NotNowMode {
  if (isWaiting) {
    return 'waiting'
  }

  if (isDenied) {
    return 'denied'
  }

  return 'server'
}

interface PromptActionState {
  status: SecretStatus | undefined
  setPendingAction: (value: KeychainPromptAction | null) => void
  setDismissedKey: (value: string | null) => void
  setHasRequestedRead: (value: boolean) => void
  setIsDeniedDismissed: (value: boolean) => void
}

function promptActionOf(state: PromptActionState): (kind: KeychainPromptAction) => Promise<void> {
  return async (kind) => {
    state.setPendingAction(kind)
    state.setDismissedKey(null)

    try {
      if (kind === 'continue') {
        state.setHasRequestedRead(true)
        state.setIsDeniedDismissed(false)
        await resolveSecretAccess('continue')

        return
      }

      if (kind === 'not-now') {
        await resolveSecretAccess('not-now')
        toast.warning(KEYCHAIN_NOT_NOW_WARNING)

        return
      }

      const outcome = await switchToFileWithFallback({ status: state.status })

      notifyFileOutcome(outcome)
    } catch (error) {
      toastError(error, errorFallback(kind))
    } finally {
      state.setPendingAction(null)
    }
  }
}

function notifyFileOutcome(outcome: SwitchToFileOutcome): void {
  if (outcome === 'moved') {
    toast.success(KEYCHAIN_MOVED_TOAST)
  }

  if (outcome === 'empty') {
    toast.success(KEYCHAIN_EMPTY_FILE_TOAST)
  }
}

interface RetryActionState {
  setDismissedKey: (value: string | null) => void
  setHasRequestedRead: (value: boolean) => void
  setIsDeniedDismissed: (value: boolean) => void
}

function retryActionOf(state: RetryActionState): () => Promise<void> {
  return async () => {
    state.setIsDeniedDismissed(false)
    state.setHasRequestedRead(true)
    state.setDismissedKey(null)

    try {
      await retrySecrets()
    } catch (error) {
      toastError(error, KEYCHAIN_PROMPT_ERROR)
    }
  }
}

interface KeychainAccessPromptParams {
  status: SecretStatus | undefined
}

export function useKeychainAccessPrompt(params: KeychainAccessPromptParams) {
  const { status } = params
  const [pendingAction, setPendingAction] = useState<KeychainPromptAction | null>(null)
  const [hasRequestedRead, setHasRequestedRead] = useState(false)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)
  const [isDeniedDismissed, setIsDeniedDismissed] = useState(false)
  const prompt = status?.prompt ?? null
  const promptKey = promptKeyOf(prompt)
  const isReading = status?.isReading === true

  const isDismissedReading = isDismissedReadingOf({
    isReading,
    pendingAction,
    dismissedKey,
    promptKey,
  })

  const isWaiting = isWaitingOf({ isDismissedReading, isReading, pendingAction })

  const isDenied = isDeniedOf({
    isDeniedStatus: status?.denied === true,
    hasRequestedRead,
    prompt,
    isDeniedDismissed,
  })

  const action = useAsyncAction(
    promptActionOf({
      status,
      setPendingAction,
      setDismissedKey,
      setHasRequestedRead,
      setIsDeniedDismissed,
    }),
  )

  const retryAction = useAsyncAction(
    retryActionOf({ setDismissedKey, setHasRequestedRead, setIsDeniedDismissed }),
  )

  const handleNotNow = () => {
    const mode = notNowMode(isWaiting, isDenied)

    if (mode === 'waiting') {
      setDismissedKey(promptKey)

      return
    }

    if (mode === 'denied') {
      setIsDeniedDismissed(true)

      return
    }

    void action.run('not-now')
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen && (!action.isRunning || isWaiting)) {
      handleNotNow()
    }
  }

  return {
    isRunning: action.isRunning || retryAction.isRunning,
    isWaiting,
    isDismissedReading,
    isDenied,
    isRetrying: retryAction.isRunning,
    pendingAction,
    handleContinue: () => {
      void action.run('continue')
    },
    handleNotNow,
    handleUseFile: () => {
      void action.run('file')
    },
    handleRetry: () => {
      void retryAction.run()
    },
    handleOpenChange,
  }
}
