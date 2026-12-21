'use client'

import { useState } from 'react'
import { toast } from 'sonner'

import {
  KEYCHAIN_PROMPT_ERROR,
  KEYCHAIN_RESTORE_ERROR,
  KEYCHAIN_RESTORED_TOAST,
} from '@/core/keychain-copy'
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

export function useRestoreKeysPrompt() {
  const [pendingAction, setPendingAction] = useState<RestorePromptAction | null>(null)

  const action = useAsyncAction(async (kind: RestorePromptAction) => {
    setPendingAction(kind)

    try {
      if (kind === 'restore') {
        await resolveSecretAccess('restore')
        toast.success(KEYCHAIN_RESTORED_TOAST)

        return
      }

      await resolveSecretAccess('not-now')
    } catch (error) {
      toastError(error, errorFallback(kind))
    } finally {
      setPendingAction(null)
    }
  })

  const handleRestore = () => {
    void action.run('restore')
  }

  const handleNotNow = () => {
    void action.run('not-now')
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
    handleRestore,
    handleNotNow,
    handleOpenChange,
  }
}
