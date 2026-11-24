'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { editStackKey } from '@/lib/api/swr-keys'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { toastError } from '@/lib/notify'

export interface ToolVersionRun {
  isRunning: boolean
  run: (action: () => Promise<string | null>) => Promise<void>
}

interface UseToolVersionRunParams {
  recordId: string
}

/**
 * Runs one synchronous tool request, then refreshes the stack and the feed.
 */
export function useToolVersionRun(params: UseToolVersionRunParams): ToolVersionRun {
  const { recordId } = params
  const [isRunning, setIsRunning] = useState(false)
  const { mutate } = useSWRConfig()

  const run = async (action: () => Promise<string | null>) => {
    setIsRunning(true)

    try {
      const versionId = await action()

      await Promise.all([mutate(editStackKey(recordId)), refreshHistoryFeeds()])

      if (!isNil(versionId)) {
        useHistoryVersionStore.getState().openVersion({ recordId, versionId })
      }
    } catch (error) {
      toastError(error)
    } finally {
      setIsRunning(false)
    }
  }

  return { isRunning, run }
}
