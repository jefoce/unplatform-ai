'use client'

import { isEmpty } from 'lodash-es'
import useSWR from 'swr'

import type { EnginePacksResponse } from '@/core/engines/engine-types'
import { scaled } from '@/core/time-scale'
import { fetchEnginePacks } from '@/lib/api/engines'
import { ENGINE_PACKS_KEY } from '@/lib/api/swr-keys'

import { packTransfers } from './transfers'

const POLL_MS = scaled(1000)

/** Engine packs, polled while a transfer runs. Settings and Jobs share it. */
export function useEnginePackStatus() {
  return useSWR<EnginePacksResponse>(ENGINE_PACKS_KEY, fetchEnginePacks, {
    dedupingInterval: POLL_MS,
    revalidateOnFocus: false,
    refreshInterval: (latest) => {
      if (isEmpty(packTransfers(latest))) {
        return 0
      }

      return POLL_MS
    },
  })
}
