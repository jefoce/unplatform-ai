'use client'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { isGenerationActiveStatus } from '@/core/types'
import { useEndpointsSnapshot } from '@/features/shared/endpoints-status-context'
import { isEndpointOffline } from '@/lib/api/endpoints-status'

/**
 * True while an active custom record's endpoint is not reachable.
 */
export function useRecordOffline(record: GenerationRecord): boolean {
  const { endpoints } = useEndpointsSnapshot()
  const source = record.source

  if (source?.kind !== 'custom' || !isGenerationActiveStatus(record.status)) {
    return false
  }

  return isEndpointOffline(endpoints, source.instanceId)
}

/**
 * True while an active custom image record's endpoint is not reachable.
 */
export function useImageRecordOffline(record: ImageRecord): boolean {
  const { endpoints } = useEndpointsSnapshot()
  const source = record.source

  if (source?.kind !== 'custom' || !isImageActive(record)) {
    return false
  }

  return isEndpointOffline(endpoints, source.instanceId)
}
