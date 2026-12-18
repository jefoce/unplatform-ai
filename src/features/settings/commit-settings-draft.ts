'use client'

import { mutate } from 'swr'

import { refreshCatalog } from '@/lib/api/catalog'
import { refreshCredits } from '@/lib/api/credits'
import { refreshEndpoints } from '@/lib/api/endpoints'
import { refreshRemoteStatus } from '@/lib/api/remote'
import { saveSecrets } from '@/lib/api/settings'
import { isEstimateKey } from '@/lib/api/swr-keys'
import { toastError } from '@/lib/notify'

import type { EndpointsDraft } from './endpoint-draft'
import type { Edits } from './settings-draft-edits'

interface CommitDraftParams {
  edits: Edits
  isSecretDirty: boolean
  endpoints: EndpointsDraft
  commitExtras: () => Promise<void>
}

/**
 * Saves the secret, endpoint and extra-setting drafts together.
 */
export async function commitDraft(params: CommitDraftParams): Promise<boolean> {
  const { edits, isSecretDirty, endpoints, commitExtras } = params

  try {
    if (isSecretDirty) {
      await saveSecrets(edits)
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
