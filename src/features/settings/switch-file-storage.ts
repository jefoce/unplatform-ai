'use client'

import {
  KEYCHAIN_CANCEL_LABEL,
  KEYCHAIN_EMPTY_FILE_BODY,
  KEYCHAIN_EMPTY_FILE_CONFIRM_LABEL,
  KEYCHAIN_EMPTY_FILE_ERROR,
  KEYCHAIN_EMPTY_FILE_TITLE,
  KEYCHAIN_SWITCH_ERROR,
  keychainOsKind,
} from '@/core/keychain-copy'
import type { SecretStatus } from '@/core/types'
import { switchSecretStorage } from '@/lib/api/settings'
import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

import { confirmFileStorage } from './file-storage-confirm'

export type SwitchToFileOutcome = 'moved' | 'empty' | 'cancelled' | 'failed'

/**
 * True when switching to a file reads saved keys from the macOS keychain.
 */
export function isMacKeychainMove(status: SecretStatus | undefined): boolean {
  if (!status || keychainOsKind(status.os) !== 'macos') {
    return false
  }

  if (status.storage === 'file') {
    return false
  }

  return status.probeState === 'needs-access' || status.probeState === 'has-access'
}

interface SwitchToFileParams {
  status: SecretStatus | undefined
  onMoveStart?: () => void
}

/**
 * Switches to file storage, offering an empty file when the keychain read is denied.
 */
export async function switchToFileWithFallback(
  params: SwitchToFileParams,
): Promise<SwitchToFileOutcome> {
  const isConfirmed = await confirmFileStorage({
    isKeychainMove: isMacKeychainMove(params.status),
  })

  if (!isConfirmed) {
    return 'cancelled'
  }

  params.onMoveStart?.()

  try {
    await switchSecretStorage('file')

    return 'moved'
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 403) {
      toastError(error, KEYCHAIN_SWITCH_ERROR)

      return 'failed'
    }
  }

  const isEmpty = await confirmAction({
    title: KEYCHAIN_EMPTY_FILE_TITLE,
    message: KEYCHAIN_EMPTY_FILE_BODY,
    confirmLabel: KEYCHAIN_EMPTY_FILE_CONFIRM_LABEL,
    cancelLabel: KEYCHAIN_CANCEL_LABEL,
    tone: 'danger',
  })

  if (!isEmpty) {
    return 'cancelled'
  }

  try {
    await switchSecretStorage('file', { isEmpty: true })

    return 'empty'
  } catch (error) {
    toastError(error, KEYCHAIN_EMPTY_FILE_ERROR)

    return 'failed'
  }
}
