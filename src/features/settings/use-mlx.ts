'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { MlxStatusResponse } from '@/core/mlx/installed-model'
import { scaled } from '@/core/time-scale'
import { refreshCatalog } from '@/lib/api/catalog'
import { fetchMlxStatus } from '@/lib/api/mlx'
import { MLX_KEY } from '@/lib/api/swr-keys'
import { toastError } from '@/lib/notify'
import { useBoolean } from '@/lib/use-boolean'

const POLL_MS = scaled(1000)

function isBusy(status: MlxStatusResponse | undefined): boolean {
  if (isNil(status)) {
    return false
  }

  const isMoving = status.models.some((model) => {
    return model.state === 'downloading' || model.state === 'queued'
  })

  return isMoving || status.engine.state === 'installing'
}

/** Names of the models the picker shows, so a change can refresh it. */
function pickerKey(status: MlxStatusResponse | undefined): string {
  return JSON.stringify(
    status?.models
      .filter((model) => {
        return model.state === 'installed'
      })
      .map((model) => {
        return [model.id, model.name, model.icon, model.presets, model.resolutions, model.base]
      }) ?? [],
  )
}

export type RunMlxAction = (action: () => Promise<MlxStatusResponse>) => Promise<boolean>

/** Engine and model state, polled while something is moving. */
export function useMlx() {
  const running = useBoolean(false)

  const { data, error, mutate } = useSWR<MlxStatusResponse>(MLX_KEY, fetchMlxStatus, {
    revalidateOnFocus: false,
    // The app-wide limit is longer than the poll, and would swallow most of it.
    dedupingInterval: POLL_MS / 2,
    refreshInterval: (latest) => {
      if (!isBusy(latest)) {
        return 0
      }

      return POLL_MS
    },
  })

  const key = pickerKey(data)
  const hasData = !isNil(data)
  const lastKey = useRef<string | null>(null)

  useEffect(() => {
    if (!hasData) {
      return
    }

    if (!isNil(lastKey.current) && lastKey.current !== key) {
      void refreshCatalog()
    }

    lastKey.current = key
  }, [hasData, key])

  /** False when it failed. The toast has the reason. */
  const run: RunMlxAction = async (action) => {
    running.on()

    try {
      await mutate(await action(), { revalidate: false })

      return true
    } catch (failure) {
      toastError(failure)

      return false
    } finally {
      running.off()
    }
  }

  return { status: data, error, run, isRunning: running.value }
}
