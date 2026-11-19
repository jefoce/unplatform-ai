'use client'

import { useCallback, useRef, useState } from 'react'
import { isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { messageOf } from '@/core/errors'
import { editStackKey } from '@/lib/api/swr-keys'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import {
  isModelMissing,
  startUpscale,
  type UpscaleRunRequest,
  waitForUpscale,
} from './upscale-action'

export interface UpscaleRunController {
  isRunning: boolean
  progress: number | null
  run: (requests: UpscaleRunRequest[]) => Promise<void>
  isDialogOpen: boolean
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

/**
 * Starts upscale jobs and refreshes the image feed when they finish.
 */
export function useUpscaleRun(): UpscaleRunController {
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const pending = useRef<UpscaleRunRequest[] | null>(null)
  const { mutate } = useSWRConfig()

  const execute = useCallback(
    async (requests: UpscaleRunRequest[]) => {
      if (requests.length === 0) {
        return
      }

      const signal = new AbortController().signal

      setIsRunning(true)
      setProgress(0)

      try {
        const started = await Promise.all(requests.map(startUpscale))

        const records = await Promise.all(
          started.map((record) => {
            return waitForUpscale({ id: record.id, signal, onProgress: setProgress })
          }),
        )

        await refreshImages()

        await Promise.all(
          [
            ...new Set(
              requests.map((request) => {
                return request.item.recordId
              }),
            ),
          ].map((recordId) => {
            return mutate(editStackKey(recordId))
          }),
        )

        if (records.some(isModelMissing)) {
          pending.current = requests
          setIsDialogOpen(true)

          return
        }

        const failed = records.find((record) => {
          return record.status === 'failed'
        })

        if (!isNil(failed)) {
          toastError(failed.error ?? 'Upscale failed')
        }
      } catch (error) {
        toastError(messageOf(error, 'Upscale failed'))
      } finally {
        setIsRunning(false)
        setProgress(null)
      }
    },
    [mutate],
  )

  const handleModelReady = useCallback(() => {
    const requests = pending.current

    pending.current = null
    setIsDialogOpen(false)

    if (!isNil(requests)) {
      void execute(requests)
    }
  }, [execute])

  const handleDialogOpenChange = useCallback((isOpen: boolean) => {
    setIsDialogOpen(isOpen)

    if (!isOpen) {
      pending.current = null
    }
  }, [])

  return {
    isRunning,
    progress,
    run: execute,
    isDialogOpen,
    onDialogOpenChange: handleDialogOpenChange,
    onModelReady: handleModelReady,
  }
}
