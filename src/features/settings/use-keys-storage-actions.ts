'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { mutate } from 'swr'

import { isOneOf } from '@/core/guards'
import {
  KEYCHAIN_MOVED_TOAST,
  KEYCHAIN_RESTORE_ERROR,
  KEYCHAIN_RESTORED_TOAST,
  KEYCHAIN_SWITCH_ERROR,
} from '@/core/keychain-copy'
import { SECRET_STORAGE_CHOICES, type SecretStorageChoice } from '@/core/secrets/keychain-access'
import { resolveSecretAccess, switchSecretStorage } from '@/lib/api/settings'
import { SECRETS_KEY } from '@/lib/api/swr-keys'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

import { confirmFileStorage, confirmSystemStorage } from './file-storage-confirm'

export function useKeysStorageActions(selectedStorage: SecretStorageChoice) {
  const [isSwitching, setIsSwitching] = useState(false)

  const switchAction = useAsyncAction(async (target: SecretStorageChoice) => {
    let isConfirmed = false

    if (target === 'file') {
      isConfirmed = await confirmFileStorage()
    } else {
      isConfirmed = await confirmSystemStorage()
    }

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

  const handleSelect = (value: string) => {
    if (!isOneOf(SECRET_STORAGE_CHOICES, value) || value === selectedStorage) {
      return
    }

    void switchAction.run(value)
  }

  const handleRestore = () => {
    void restoreAction.run()
  }

  return {
    isBusy: switchAction.isRunning || restoreAction.isRunning,
    isSwitching,
    isRestoring: restoreAction.isRunning,
    handleSelect,
    handleRestore,
  }
}
