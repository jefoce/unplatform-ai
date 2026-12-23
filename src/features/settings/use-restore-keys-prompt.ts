'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import {
  KEYCHAIN_PROMPT_ERROR,
  KEYCHAIN_RESTORE_ERROR,
  KEYCHAIN_RESTORED_TOAST,
} from '@/core/keychain-copy'
import type { SecretPrompt } from '@/core/secrets/keychain-access'
import type { SecretStatus } from '@/core/types'
import { resolveSecretAccess } from '@/lib/api/settings'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

export type RestorePromptAction = 'restore' | 'not-now'

function errorFallback(kind: RestorePromptAction): string {
  if (kind === 'restore') {
    return KEYCHAIN_RESTORE_ERROR
  }

  return KEYCHAIN_PROMPT_ERROR
}

function restorePromptKey(prompt: SecretPrompt | null): string | null {
  if (isNil(prompt)) {
    return null
  }

  return `${prompt.kind}:${prompt.os}:${prompt.names.join(',')}`
}

interface DismissState {
  isReading: boolean
  pendingAction: RestorePromptAction | null
  dismissedKey: string | null
  promptKey: string | null
}

function isDismissedReadingOf(state: DismissState): boolean {
  if (isNil(state.promptKey) || state.dismissedKey !== state.promptKey) {
    return false
  }

  return state.isReading || state.pendingAction === 'restore'
}

interface RestoreKeysPromptParams {
  status: SecretStatus | undefined
}

export function useRestoreKeysPrompt(params: RestoreKeysPromptParams) {
  const { status } = params
  const [pendingAction, setPendingAction] = useState<RestorePromptAction | null>(null)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)
  const isReading = status?.isReading === true
  const promptKey = restorePromptKey(status?.prompt ?? null)

  const isDismissedReading = isDismissedReadingOf({
    isReading,
    pendingAction,
    dismissedKey,
    promptKey,
  })

  const isWaiting = !isDismissedReading && (isReading || pendingAction === 'restore')
  const wasReading = useRef(false)
  const didRequestRestore = useRef(false)

  useEffect(() => {
    const didFinish = wasReading.current && !isReading

    wasReading.current = isReading

    if (!didFinish) {
      return
    }

    const didRestore = didRequestRestore.current

    didRequestRestore.current = false

    if (!didRestore || status?.loaded !== true || status.denied === true) {
      return
    }

    toast.success(KEYCHAIN_RESTORED_TOAST)
  }, [isReading, status?.denied, status?.loaded])

  const action = useAsyncAction(async (kind: RestorePromptAction) => {
    setPendingAction(kind)

    try {
      await resolveSecretAccess(kind)
    } catch (error) {
      if (kind === 'restore') {
        didRequestRestore.current = false
      }

      toastError(error, errorFallback(kind))
    } finally {
      setPendingAction(null)
    }
  })

  const handleRestore = () => {
    didRequestRestore.current = true
    void action.run('restore')
  }

  const handleNotNow = () => {
    if (isWaiting) {
      setDismissedKey(promptKey)

      return
    }

    void action.run('not-now')
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen || (action.isRunning && !isWaiting)) {
      return
    }

    handleNotNow()
  }

  return {
    isRunning: action.isRunning,
    pendingAction,
    isWaiting,
    isDismissedReading,
    handleRestore,
    handleNotNow,
    handleOpenChange,
  }
}
