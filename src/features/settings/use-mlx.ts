'use client'

import type { MlxStatusResponse } from '@/core/mlx/installed-model'
import { useMlxStatus } from '@/features/models/use-mlx-status'
import { toastError } from '@/lib/notify'
import { useBoolean } from '@/lib/use-boolean'

export type RunMlxAction = (action: () => Promise<MlxStatusResponse>) => Promise<boolean>

/** Engine and model state, and the one way to change it. */
export function useMlx() {
  const running = useBoolean(false)
  const { data, error, mutate } = useMlxStatus()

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
