'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { mutate } from 'swr'

import { isOneOf } from '@/core/guards'
import {
  KEYCHAIN_EMPTY_FILE_TOAST,
  KEYCHAIN_LEFTOVER_ERROR,
  KEYCHAIN_LEFTOVER_TOAST,
  KEYCHAIN_MOVED_TOAST,
  KEYCHAIN_RESTORE_ERROR,
  KEYCHAIN_RESTORED_TOAST,
  KEYCHAIN_SWITCH_ERROR,
} from '@/core/keychain-copy'
import { SECRET_STORAGE_CHOICES, type SecretStorageChoice } from '@/core/secrets/keychain-access'
import type { SecretStatus } from '@/core/types'
import { resolveSecretAccess, switchSecretStorage } from '@/lib/api/settings'
import { SECRETS_KEY } from '@/lib/api/swr-keys'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

import { confirmSystemStorage } from './file-storage-confirm'
import { type SwitchToFileOutcome, switchToFileWithFallback } from './switch-file-storage'

async function applyFileOutcome(outcome: SwitchToFileOutcome): Promise<void> {
  if (outcome !== 'moved' && outcome !== 'empty') {
    return
  }

  await mutate(SECRETS_KEY)

  if (outcome === 'empty') {
    toast.success(KEYCHAIN_EMPTY_FILE_TOAST)

    return
  }

  toast.success(KEYCHAIN_MOVED_TOAST)
}

export function useKeysStorageActions(selectedStorage: SecretStorageChoice, status: SecretStatus) {
  const [isSwitching, setIsSwitching] = useState(false)

  const switchAction = useAsyncAction(async (target: SecretStorageChoice) => {
    if (target === 'file') {
      try {
        const outcome = await switchToFileWithFallback({
          status,
          onMoveStart: () => {
            setIsSwitching(true)
          },
        })

        await applyFileOutcome(outcome)
      } finally {
        setIsSwitching(false)
      }

      return
    }

    const isConfirmed = await confirmSystemStorage()

    if (!isConfirmed) {
      return
    }

    setIsSwitching(true)

    try {
      await switchSecretStorage(target)
      await mutate(SECRETS_KEY)
      toast.success(KEYCHAIN_MOVED_TOAST)
    } catch (error) {
      toastError(error, KEYCHAIN_SWITCH_ERROR)
    } finally {
      setIsSwitching(false)
    }
  })

  const restoreAction = useAsyncAction(async () => {
    try {
      await resolveSecretAccess('restore')
      await mutate(SECRETS_KEY)
      toast.success(KEYCHAIN_RESTORED_TOAST)
    } catch (error) {
      toastError(error, KEYCHAIN_RESTORE_ERROR)
    }
  })

  const cleanupAction = useAsyncAction(async () => {
    try {
      // Saving the storage already in use finishes the cleanup of the old one.
      await switchSecretStorage(status.storageChoice)
      await mutate(SECRETS_KEY)
      toast.success(KEYCHAIN_LEFTOVER_TOAST)
    } catch (error) {
      toastError(error, KEYCHAIN_LEFTOVER_ERROR)
    }
  })

  const handleSelect = (value: string) => {
    if (!isOneOf(SECRET_STORAGE_CHOICES, value) || value === selectedStorage) {
      return
    }

    void switchAction.run(value)
  }

  const handleRestore = () => {
    void restoreAction.run()
  }

  const handleCleanup = () => {
    void cleanupAction.run()
  }

  return {
    isBusy: switchAction.isRunning || restoreAction.isRunning || cleanupAction.isRunning,
    isSwitching,
    isRestoring: restoreAction.isRunning,
    isCleaning: cleanupAction.isRunning,
    handleSelect,
    handleRestore,
    handleCleanup,
  }
}
