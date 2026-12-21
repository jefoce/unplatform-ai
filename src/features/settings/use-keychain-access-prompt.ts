'use client'

import { useState } from 'react'
import { toast } from 'sonner'

import {
  KEYCHAIN_NOT_NOW_WARNING,
  KEYCHAIN_PROMPT_ERROR,
  KEYCHAIN_READ_ERROR,
  KEYCHAIN_SWITCH_ERROR,
} from '@/core/keychain-copy'
import { resolveSecretAccess, switchSecretStorage } from '@/lib/api/settings'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

import { confirmFileStorage } from './file-storage-confirm'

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

export function useKeychainAccessPrompt() {
  const [pendingAction, setPendingAction] = useState<KeychainPromptAction | null>(null)

  const action = useAsyncAction(async (kind: KeychainPromptAction) => {
    setPendingAction(kind)

    try {
      if (kind === 'continue') {
        await resolveSecretAccess('continue')

        return
      }

      if (kind === 'not-now') {
        await resolveSecretAccess('not-now')
        toast.warning(KEYCHAIN_NOT_NOW_WARNING)

        return
      }

      const isConfirmed = await confirmFileStorage()

      if (!isConfirmed) {
        return
      }

      await switchSecretStorage('file')
    } catch (error) {
      toastError(error, errorFallback(kind))
    } finally {
      setPendingAction(null)
    }
  })

  const handleContinue = () => {
    void action.run('continue')
  }

  const handleNotNow = () => {
    void action.run('not-now')
  }

  const handleUseFile = () => {
    void action.run('file')
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen || action.isRunning) {
      return
    }

    handleNotNow()
  }

  return {
    isRunning: action.isRunning,
    pendingAction,
    handleContinue,
    handleNotNow,
    handleUseFile,
    handleOpenChange,
  }
}
