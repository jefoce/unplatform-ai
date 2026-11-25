'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { type RESTORE_KINDS } from '@/core/tools/restore'
import { RESTORE_NO_FACES_MESSAGE } from '@/core/tools/restore-gate'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { startModelDownload } from '@/lib/api/models'
import { BUILTIN_MODELS_KEY } from '@/lib/api/swr-keys'
import type { HistoryItem } from '@/lib/feed/output-items'
import { toastError } from '@/lib/notify'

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
  const { mutate } = useSWRConfig()
  const runs = useToolRuns({ item, versionId })
  const { restoreSources } = useToolSources(item.recordKind)
  const [customSource, setCustomSource] = useState<ToolAvailabilityEntry | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [runMessage, setRunMessage] = useState<string | null>(null)
  const optionValues = useToolOptionValues(customSource, [])

  const runRestore = (kind: RestoreKind) => {
    void runs.runRestore(kind, customSource).then((result) => {
      if (isNil(result)) {
        return
      }

      if (result.record.outcome === 'no-faces') {
        setRunMessage(result.record.message ?? RESTORE_NO_FACES_MESSAGE)

        return
      }

      onClose()
    })
  }

  const handleDownload = async (modelId: string) => {
    setIsDownloading(true)

    try {
      await startModelDownload(modelId)
      void mutate(BUILTIN_MODELS_KEY)
    } catch (error) {
      toastError(error)
    } finally {
      setIsDownloading(false)
    }
  }

  const handleCustomSelect = (source: ToolAvailabilityEntry) => {
    setCustomSource(source)
  }

  const handleBuiltinSelect = () => {
    setCustomSource(null)
  }

  return {
    isRunning: runs.isRestoreRunning,
    runRestore,
    handleDownload,
    isDownloading,
    runMessage,
    sources: restoreSources,
    customSource,
    handleCustomSelect,
    handleBuiltinSelect,
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
  }
}
