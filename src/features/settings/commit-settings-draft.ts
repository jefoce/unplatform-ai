'use client'

import { isString } from 'lodash-es'
import { mutate } from 'swr'

import { isRecord } from '@/core/guards'
import type { SecretStatus } from '@/core/types'
import { refreshCatalog } from '@/lib/api/catalog'
import { refreshCredits } from '@/lib/api/credits'
import { refreshEndpoints } from '@/lib/api/endpoints'
import { refreshRemoteStatus } from '@/lib/api/remote'
import { saveSecrets, switchSecretStorage } from '@/lib/api/settings'
import { isEstimateKey } from '@/lib/api/swr-keys'
import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'

import type { EndpointsDraft } from './endpoint-draft'
import { confirmFileStorageSave } from './file-storage-confirm'
import type { Edits } from './settings-draft-edits'

interface CommitDraftParams {
  edits: Edits
  isSecretDirty: boolean
  endpoints: EndpointsDraft
  commitExtras: () => Promise<void>
  status: SecretStatus | undefined
}

interface SaveSecretDraftParams {
  edits: Edits
  status: SecretStatus | undefined
}

function isFileStorageRequiredError(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 409) {
    return false
  }

  if (error.message.includes('file-storage-required')) {
    return true
  }

  return (
    isRecord(error.body) &&
    isString(error.body.error) &&
    error.body.error.includes('file-storage-required')
  )
}

async function saveSecretDraft(params: SaveSecretDraftParams): Promise<boolean> {
  const { edits, status } = params
  const shouldConfirmFile = status?.requiresFileConsent === true && status.storageChoice !== 'file'
  let didConsent = false

  if (shouldConfirmFile) {
    const isConfirmed = await confirmFileStorageSave()

    if (!isConfirmed) {
      return false
    }

    await switchSecretStorage('file')
    didConsent = true
  }

  try {
    await saveSecrets(edits)

    return true
  } catch (error) {
    if (!isFileStorageRequiredError(error) || didConsent) {
      throw error
    }

    const isConfirmed = await confirmFileStorageSave()

    if (!isConfirmed) {
      return false
    }

    await switchSecretStorage('file')
    await saveSecrets(edits)

    return true
  }
}

/**
 * Saves the secret, endpoint and extra-setting drafts together.
 */
export async function commitDraft(params: CommitDraftParams): Promise<boolean> {
  const { edits, isSecretDirty, endpoints, commitExtras, status } = params

  try {
    if (isSecretDirty) {
      const didSaveSecrets = await saveSecretDraft({ edits, status })

      if (!didSaveSecrets) {
        return false
      }
    }

    if (endpoints.isDirty) {
      await endpoints.onSave()
    }

    await commitExtras()
    await Promise.all([refreshCredits(), refreshRemoteStatus(), refreshCatalog()])
    await refreshEndpoints()

    if (isSecretDirty || endpoints.isDirty) {
      await mutate(isEstimateKey)
    }

    return true
  } catch (error) {
    toastError(error, 'Save failed')

    return false
  }
}
