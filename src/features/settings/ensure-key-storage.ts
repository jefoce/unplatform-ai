'use client'

import type { SecretStatus } from '@/core/types'
import { switchSecretStorage } from '@/lib/api/settings'

import { confirmFileStorageSave } from './file-storage-confirm'

/** True when this computer has no keychain and the user did not agree to a file yet. */
export function needsFileConsent(status: SecretStatus | undefined): boolean {
  return status?.requiresFileConsent === true && status.storageChoice !== 'file'
}

/** Asks before the first key goes into a file. False when the user said no. */
export async function ensureKeyStorage(status: SecretStatus | undefined): Promise<boolean> {
  if (!needsFileConsent(status)) {
    return true
  }

  if (!(await confirmFileStorageSave())) {
    return false
  }

  await switchSecretStorage('file')

  return true
}
