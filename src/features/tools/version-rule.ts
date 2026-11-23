'use client'

import { resolveParentVersion } from '@/core/edits/parent-version'
import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { getEditStack } from '@/lib/api/edits'
import { type HistoryItem, recordCoverVersion } from '@/lib/feed/output-items'

export interface ToolParentParams {
  item: HistoryItem
  fromVersionId?: string | null
}

/**
 * Parent for a tool run started from one card.
 * Explicit choice first, then the version open in the stage, then the cover.
 */
export function toolParentVersion(params: ToolParentParams): string | null {
  const { item, fromVersionId } = params
  const viewed = useHistoryVersionStore.getState().viewed

  return resolveParentVersion({
    fromVersionId: fromVersionId ?? null,
    viewedVersionId: viewedVersionIdOf(item.recordId, viewed),
    coverVersionId: recordCoverVersion(item),
  })
}

/**
 * Cover of one saved record, read after a run refreshed the stack.
 */
export async function recordCoverVersionOf(recordId: string): Promise<string | null> {
  const stack = await getEditStack(recordId)

  return stack.coverId
}
