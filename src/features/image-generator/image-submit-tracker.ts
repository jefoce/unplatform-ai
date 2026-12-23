'use client'

import type { FriendlyError } from '@/core/provider-errors/types'
import { recordModelSubmitFailure } from '@/features/generator/model/provider-failing-store'

export interface ImageSubmitTracker {
  begin(): void
  accepted(): void
  recordFailure(entry: FriendlyError): void
}

/**
 * Tracks one image submit attempt without counting pre-submit validation errors.
 */
export function createImageSubmitTracker(modelId: string): ImageSubmitTracker {
  let isSent = false

  return {
    begin: () => {
      isSent = true
    },
    accepted: () => {
      isSent = false
    },
    recordFailure: (entry) => {
      if (!isSent) {
        return
      }

      recordModelSubmitFailure({ modelId, kind: entry.kind, reason: entry.title })
    },
  }
}
