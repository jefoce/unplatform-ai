'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { MlxStatusResponse } from '@/core/mlx/installed-model'
import { scaled } from '@/core/time-scale'
import { fetchMlxStatus } from '@/lib/api/mlx'
import { MLX_KEY } from '@/lib/api/swr-keys'

import { isMlxTransfer } from './transfers'

const POLL_MS = scaled(1000)

function isBusy(status: MlxStatusResponse | undefined): boolean {
  if (isNil(status)) {
    return false
  }

  return status.models.some(isMlxTransfer) || status.engine.state === 'installing'
}

/** Engine and models of this Mac, polled while something is moving. Settings and Jobs share it. */
export function useMlxStatus() {
  return useSWR<MlxStatusResponse>(MLX_KEY, fetchMlxStatus, {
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
}
