'use client'

import { useCallback } from 'react'
import useSWR, { useSWRConfig } from 'swr'

import type { EnginePacksResponse, EnginePackView } from '@/core/engines/engine-types'
import { scaled } from '@/core/time-scale'
import {
  cancelEnginePack,
  deleteEnginePack,
  downloadEnginePack,
  fetchEnginePacks,
} from '@/lib/api/engines'
import { ENGINE_PACKS_KEY, STORAGE_KEY } from '@/lib/api/swr-keys'

const POLL_MS = scaled(1000)

function isActivePack(pack: EnginePackView): boolean {
  return pack.state === 'downloading' || pack.state === 'verifying'
}

/**
 * Engine pack and probe data, polled while a transfer runs.
 */
export function useEnginePacks() {
  const { mutate: mutateGlobal } = useSWRConfig()

  const { data, error, isLoading, mutate } = useSWR<EnginePacksResponse>(
    ENGINE_PACKS_KEY,
    fetchEnginePacks,
    {
      dedupingInterval: POLL_MS,
      revalidateOnFocus: false,
      refreshInterval: (latest) => {
        const isActive = latest?.packs.some(isActivePack) === true

        if (isActive) {
          return POLL_MS
        }

        return 0
      },
    },
  )

  const refresh = useCallback(async () => {
    await mutate()
    await mutateGlobal(STORAGE_KEY)
  }, [mutate, mutateGlobal])

  const start = useCallback(
    async (id: string) => {
      await downloadEnginePack(id)
      await refresh()
    },
    [refresh],
  )

  const cancel = useCallback(
    async (id: string) => {
      await cancelEnginePack(id)
      await refresh()
    },
    [refresh],
  )

  const remove = useCallback(
    async (id: string) => {
      await deleteEnginePack(id)
      await refresh()
    },
    [refresh],
  )

  return { data, error, isLoading, start, cancel, remove }
}
