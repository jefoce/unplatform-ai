'use client'

import { useCallback } from 'react'
import { isString } from 'lodash-es'
import useSWR, { useSWRConfig } from 'swr'

import type { ModelInstallView } from '@/core/models/model-types'
import { scaled } from '@/core/time-scale'
import {
  cancelModelDownload,
  deleteModel,
  listBuiltinModels,
  startModelDownload,
} from '@/lib/api/models'
import { BUILTIN_MODELS_KEY, STORAGE_KEY, TOOLS_AVAILABLE_PREFIX } from '@/lib/api/swr-keys'

const POLL_MS = scaled(1000)

function isActiveModel(model: ModelInstallView): boolean {
  return model.state === 'downloading' || model.state === 'verifying'
}

export interface ModelDownloadController {
  models: ModelInstallView[]
  error: unknown
  isLoading: boolean
  start: (id: string) => Promise<void>
  cancel: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
}

/**
 * Lists the built-in models and polls while a download runs.
 * Actions refresh the list and the storage totals.
 */
export function useModelDownload(): ModelDownloadController {
  const { data, error, isLoading, mutate } = useSWR<ModelInstallView[]>(
    BUILTIN_MODELS_KEY,
    listBuiltinModels,
    {
      // The global 10 s dedupe window would floor the poll interval.
      dedupingInterval: POLL_MS,
      revalidateOnFocus: false,
      refreshInterval: (latest) => {
        const isActive = latest?.some(isActiveModel) ?? false
        const interval = isActive ? POLL_MS : 0

        return interval
      },
    },
  )

  const { mutate: mutateGlobal } = useSWRConfig()

  const refresh = useCallback(async () => {
    const isToolsKey = (key: unknown) => {
      return isString(key) && key.startsWith(TOOLS_AVAILABLE_PREFIX)
    }

    await Promise.all([mutate(), mutateGlobal(STORAGE_KEY), mutateGlobal(isToolsKey)])
  }, [mutate, mutateGlobal])

  const start = useCallback(
    async (id: string) => {
      await startModelDownload(id)
      await refresh()
    },
    [refresh],
  )

  const cancel = useCallback(
    async (id: string) => {
      await cancelModelDownload(id)
      await refresh()
    },
    [refresh],
  )

  const remove = useCallback(
    async (id: string) => {
      await deleteModel(id)
      await refresh()
    },
    [refresh],
  )

  return { models: data ?? [], error, isLoading, start, cancel, remove }
}
