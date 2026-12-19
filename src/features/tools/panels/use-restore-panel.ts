'use client'

import { useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { type RESTORE_KINDS, RESTORE_MODEL_IDS, restoreDownloadIdsFor } from '@/core/tools/restore'
import { RESTORE_NO_FACES_MESSAGE } from '@/core/tools/restore-gate'
import { missingModelIdsOf, type ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRuns } from '../use-tool-runs'
import { useToolSources } from '../use-tool-sources'
import { useToolOptionValues } from './use-tool-option-values'

type RestoreKind = (typeof RESTORE_KINDS)[number]

interface UseRestorePanelParams {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
}

/**
 * Restore runner, custom engines and built-in model refresh.
 */
export function useRestorePanel(params: UseRestorePanelParams) {
  const { item, versionId, onClose } = params
  const runs = useToolRuns({ item, versionId })
  const download = useToolModelDownload({ owner: { toolKind: 'restore', recordId: item.recordId } })
  const { restoreSources, isLoading } = useToolSources(item.recordKind)
  const [customSource, setCustomSource] = useState<ToolAvailabilityEntry | null>(null)
  const [runMessage, setRunMessage] = useState<string | null>(null)
  const optionValues = useToolOptionValues('restore', customSource)

  const runRestore = (kind: RestoreKind) => {
    const run = () => {
      void runs
        .runRestore(kind, { source: customSource, toolOptions: optionValues.values })
        .then((result) => {
          if (isNil(result)) {
            return
          }

          const missingIds = missingModelIdsOf(result.record.error)

          if (!isEmpty(missingIds)) {
            download.openFor(missingIds)

            return
          }

          if (result.record.outcome === 'no-faces') {
            setRunMessage(result.record.message ?? RESTORE_NO_FACES_MESSAGE)

            return
          }

          onClose()
        })
    }

    let modelIds: string[] = []

    if (isNil(customSource)) {
      modelIds = [...RESTORE_MODEL_IDS[kind]]
    }

    download.check({ modelIds, onReady: run })
  }

  const handleDownload = (modelId: string) => {
    download.openFor(restoreDownloadIdsFor(modelId))
  }

  const handleCustomSelect = (source: ToolAvailabilityEntry) => {
    setCustomSource(source)
  }

  const handleBuiltinSelect = () => {
    setCustomSource(null)
  }

  return {
    isRunning: runs.isRestoreRunning,
    priceUsd: customSource?.priceUsd ?? null,
    runRestore,
    download,
    handleDownload,
    isDownloading: download.isDownloading,
    runMessage,
    sources: restoreSources,
    isSourcesLoading: isLoading,
    customSource,
    handleCustomSelect,
    handleBuiltinSelect,
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
  }
}
