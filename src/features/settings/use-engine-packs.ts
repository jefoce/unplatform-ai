'use client'

import { useCallback } from 'react'
import { useSWRConfig } from 'swr'

import { useEnginePackStatus } from '@/features/models/use-enginepack-status'
import { cancelEnginePack, deleteEnginePack, downloadEnginePack } from '@/lib/api/engines'
import { STORAGE_KEY } from '@/lib/api/swr-keys'

/**
 * Engine pack and probe data, polled while a transfer runs.
 */
export function useEnginePacks() {
  const { mutate: mutateGlobal } = useSWRConfig()

  const { data, error, isLoading, mutate } = useEnginePackStatus()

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
