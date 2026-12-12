'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { HISTORY_POLL_MS } from '@/core/constants'
import { type AttachedTo, type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { refreshCredits } from '@/lib/api/credits'
import { getImage } from '@/lib/api/images'
import { ApiError } from '@/lib/fetcher'
import { refreshImages } from '@/lib/image-feed-refresh'

import { type MaskRun, useMaskRunStore } from './mask-runs'

function openMaskSource(attached: AttachedTo): void {
  setWorkspaceTab('image')
  useHistoryViewerStore.getState().openRecord({ id: attached.recordId, kind: 'image' })
}

interface CheckMaskRunParams {
  run: MaskRun
  remove: (id: string) => void
}

/**
 * Reads one run, drops a deleted one and toasts a finished one.
 */
async function checkMaskRun(params: CheckMaskRunParams): Promise<void> {
  const { run, remove } = params
  let record: ImageRecord | null = null

  try {
    record = await getImage(run.id)
  } catch (error) {
    // A cancelled run is deleted. Any other failure retries next tick.
    if (!(error instanceof ApiError) || error.status !== 404) {
      return
    }
  }

  if (!isNil(record) && isImageActive(record)) {
    return
  }

  remove(run.id)

  if (isNil(record)) {
    return
  }

  const isReady = record.status === 'completed' || record.status === 'partial'

  if (!isReady) {
    return
  }

  toast.success('Mask edit ready', {
    action: {
      label: 'Open',
      onClick: () => {
        openMaskSource(run.attachedTo)
      },
    },
  })

  void refreshCredits(true)
  await refreshImages()
}

/**
 * Polls the mask runs started in this session and toasts the ready ones.
 */
export function useMaskRunWatch(): void {
  const runs = useMaskRunStore((state) => {
    return state.runs
  })

  const remove = useMaskRunStore((state) => {
    return state.remove
  })

  useEffect(() => {
    if (runs.length === 0) {
      return
    }

    const check = async (): Promise<void> => {
      for (const run of runs) {
        await checkMaskRun({ run, remove })
      }
    }

    void check()

    const timer = setInterval(() => {
      void check()
    }, HISTORY_POLL_MS)

    return () => {
      clearInterval(timer)
    }
  }, [runs, remove])
}
