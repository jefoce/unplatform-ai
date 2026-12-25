'use client'

import { useCallback } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { cancelEnginePack } from '@/lib/api/engines'
import { pauseMlxModel } from '@/lib/api/mlx'
import { toastError } from '@/lib/notify'
import { useUpdateStore } from '@/lib/update-store'

import {
  mlxTransfers,
  packTransfers,
  type Transfer,
  type TransferStop,
  updateTransfers,
} from './transfers'
import { useEnginePackStatus } from './use-enginepack-status'
import { useMlxOutcomes } from './use-mlx-outcomes'
import { useMlxStatus } from './use-mlx-status'

interface TransferController {
  transfers: Transfer[]
  stop: (target: TransferStop) => Promise<void>
}

/** Every download of the app except the built-in models, wherever it was started. */
export function useTransfers(): TransferController {
  const { data: mlx, mutate: mutateMlx } = useMlxStatus()
  const { data: packs, mutate: mutatePacks } = useEnginePackStatus()

  const update = useUpdateStore(
    useShallow((state) => {
      return {
        status: state.status,
        downloaded: state.progress?.downloaded ?? 0,
        total: state.progress?.total ?? null,
      }
    }),
  )

  useMlxOutcomes(mlx)

  const stop = useCallback(
    async (target: TransferStop) => {
      try {
        if (target.kind === 'mlx') {
          await mutateMlx(await pauseMlxModel(target.modelId), { revalidate: false })

          return
        }

        await cancelEnginePack(target.packId)
        await mutatePacks()
      } catch (error) {
        toastError(error)
      }
    },
    [mutateMlx, mutatePacks],
  )

  return {
    transfers: [...updateTransfers(update), ...packTransfers(packs), ...mlxTransfers(mlx)],
    stop,
  }
}
