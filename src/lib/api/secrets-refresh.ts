'use client'

import { mutate } from 'swr'

import { isNonEmptyString } from '@/core/guards'

import { refreshCatalog } from './catalog'
import { refreshCredits } from './credits'
import { refreshEndpoints } from './endpoints'
import { refreshRemoteStatus } from './remote'
import {
  BUILTIN_MODELS_KEY,
  CLEAN_UP_ENGINES_KEY,
  isEstimateKey,
  TOOLS_AVAILABLE_PREFIX,
} from './swr-keys'

/**
 * Revalidates the client caches that may hold a no-key answer after the keychain prompt resolves.
 */
export async function refreshSecretData(): Promise<void> {
  await Promise.all([refreshCatalog(), refreshCredits(), refreshEndpoints(), refreshRemoteStatus()])

  await mutate((key) => {
    if (!isNonEmptyString(key)) {
      return isEstimateKey(key)
    }

    return (
      key === BUILTIN_MODELS_KEY ||
      key === CLEAN_UP_ENGINES_KEY ||
      key.startsWith(TOOLS_AVAILABLE_PREFIX)
    )
  })
}
