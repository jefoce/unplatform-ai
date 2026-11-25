'use client'

import { useSWRConfig } from 'swr'

import { type RESTORE_KINDS, type RestoreRequest } from '@/core/tools/restore'
import { BUILTIN_MODELS_KEY } from '@/lib/api/swr-keys'
import { RESTORE_ROUTE } from '@/lib/api/tools'
import type { HistoryItem } from '@/lib/feed/output-items'
import { apiPost } from '@/lib/fetcher'

import { useToolVersionRun } from '../use-tool-version-run'

type RestoreKind = (typeof RESTORE_KINDS)[number]

interface VersionResult {
  versionId: string | null
}

interface UseRestorePanelParams {
  item: HistoryItem
  versionId: string | null
}

/**
 * Restore runner and built-in model refresh for the Restore panel.
 */
export function useRestorePanel(params: UseRestorePanelParams) {
  const { item, versionId } = params
  const { mutate } = useSWRConfig()
  const run = useToolVersionRun({ recordId: item.recordId })

  const handleRun = (kind: RestoreKind) => {
    void run.run(async () => {
      const result = await apiPost<VersionResult>(RESTORE_ROUTE, {
        recordId: item.recordId,
        fromVersionId: versionId ?? undefined,
        kind,
      } satisfies RestoreRequest)

      return result.versionId
    })
  }

  const handleModelDownloaded = () => {
    void mutate(BUILTIN_MODELS_KEY)
  }

  return { isRunning: run.isRunning, handleRun, handleModelDownloaded }
}
