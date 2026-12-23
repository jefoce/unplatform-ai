import 'server-only'

import { isGenerationActiveStatus } from '@/core/types'

import { shortErrorText } from '../health/endpoint-health-report'
import { updateGeneration } from '../repos/generations'

const OFFLINE_ERROR_PREFIX = 'upai:comfy_unavailable:'

/** The pill shows only after the endpoint crossed the failure threshold. */
export async function writeTransientOffline(id: string, error: unknown): Promise<void> {
  const text = `${OFFLINE_ERROR_PREFIX} ${shortErrorText(error)}`

  await updateGeneration(id, (latest) => {
    if (!isGenerationActiveStatus(latest.status) || latest.error === text) {
      return null
    }

    return { ...latest, error: text, errorStatus: undefined }
  })
}
