'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { HISTORY_POLL_MS } from '@/core/constants'
import { type AttachedTo, isImageActive } from '@/core/schemas/image-record'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { refreshCredits } from '@/lib/api/credits'
import { getImage } from '@/lib/api/images'
import { refreshImages } from '@/lib/image-feed-refresh'

import { useMaskRunStore } from './mask-runs'

function openMaskSource(attached: AttachedTo): void {
  setWorkspaceTab('image')
  useHistoryViewerStore.getState().openRecord({ id: attached.recordId, kind: 'image' })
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
        const record = await getImage(run.id)

        if (!isNil(record) && isImageActive(record)) {
          continue
        }

        remove(run.id)

        if (isNil(record)) {
          continue
        }

        const isReady = record.status === 'completed' || record.status === 'partial'

        if (!isReady) {
          continue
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
