import 'server-only'

import { isNil } from 'lodash-es'

import type { SecretName } from '@/core/secret-names'

import { HttpError } from '../errors'
import { secretStatus } from '../secrets'
import { FILE_STORAGE_REQUIRED_MESSAGE } from '../secrets/access'

/** Checked before a connection starts, else it would end with nowhere to keep its keys. */
export function assertCanSave(names: readonly SecretName[]): void {
  const { requiresFileConsent: isConsentMissing, keys } = secretStatus()

  if (isConsentMissing) {
    throw new HttpError(409, FILE_STORAGE_REQUIRED_MESSAGE)
  }

  const fixed = names.find((name) => {
    return keys[name].source === 'env'
  })

  if (!isNil(fixed)) {
    throw new HttpError(409, `${fixed} is set by environment`)
  }
}
