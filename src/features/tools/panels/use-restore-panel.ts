'use client'

import { useSWRConfig } from 'swr'

import type { RESTORE_KINDS } from '@/core/tools/restore'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { BUILTIN_MODELS_KEY } from '@/lib/api/swr-keys'
import type { HistoryItem } from '@/lib/feed/output-items'

import { useToolRuns } from '../use-tool-runs'

type RestoreKind = (typeof RESTORE_KINDS)[number]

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
  const runs = useToolRuns({ item, versionId })

  const handleRun = (kind: RestoreKind, source: ToolAvailabilityEntry | null) => {
    return runs.runRestore(kind, source)
  }

  const handleModelDownloaded = () => {
    void mutate(BUILTIN_MODELS_KEY)
  }

  return { isRunning: runs.isRestoreRunning, handleRun, handleModelDownloaded }
}
