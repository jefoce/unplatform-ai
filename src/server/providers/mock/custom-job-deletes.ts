import 'server-only'

import type { UpaiJobKind } from '@/core/protocol/upai'

import { globalState } from '../../global-state'
import type { JobRef } from '../types'

export interface DeletedCustomMockResult {
  jobId: string
  kind: UpaiJobKind
}

const deletedResults = globalState<DeletedCustomMockResult[]>('customMockDeletedResults', () => {
  return []
})

/**
 * Called by the mock adapters so tests can assert the delete route.
 */
export function recordCustomMockDelete(job: JobRef, kind: UpaiJobKind): void {
  deletedResults.push({ jobId: job.jobId, kind })
}

export function deletedCustomMockResults(): readonly DeletedCustomMockResult[] {
  return deletedResults
}

export function __resetCustomMockDeletesForTests(): void {
  deletedResults.length = 0
}
