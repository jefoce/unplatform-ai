'use client'

import { useCallback, useRef, useState } from 'react'
import { find, isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { cancelTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { startToolRun, trackToolRun } from './tool-run'
import { isModelMissing, upscaleBody, type UpscaleRunRequest } from './upscale-action'

interface UpscaleJobsParams {
  requests: UpscaleRunRequest[]
  onProgress: (progress: number | null) => void
  onStarted: (ids: string[]) => void
}

async function runUpscaleJobs(params: UpscaleJobsParams): Promise<ToolRecord[]> {
  const { requests, onProgress, onStarted } = params
  const tools: ToolRecord[] = []

  for (const request of requests) {
    tools.push(await startToolRun(upscaleBody(request)))
  }

  onStarted(
    tools.map((tool) => {
      return tool.id
    }),
  )

  return Promise.all(
    tools.map((tool) => {
      return trackToolRun(tool.id, onProgress).onComplete()
    }),
  )
}

interface UpscaleJob {
  isRunning: boolean
  progress: number | null
  run: (requests: UpscaleRunRequest[]) => Promise<void>
  cancel: () => Promise<void>
}

function useUpscaleJob(onMissing: (requests: UpscaleRunRequest[]) => void): UpscaleJob {
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const activeIds = useRef<string[]>([])
  const abortRef = useRef<AbortController | null>(null)

  const execute = useCallback(
    async (requests: UpscaleRunRequest[]) => {
      if (requests.length === 0) {
        return
      }

      const controller = new AbortController()

      abortRef.current = controller
      setIsRunning(true)
      setProgress(0)

      try {
        const records = await runUpscaleJobs({
          requests,
          onProgress: setProgress,
          onStarted: (ids) => {
            activeIds.current = ids
          },
        })

        if (controller.signal.aborted) {
          return
        }

        if (records.some(isModelMissing)) {
          onMissing(requests)

          return
        }

        const failed = find(records, { status: 'failed' })

        if (!isNil(failed)) {
          toastError(failed.error ?? 'Upscale failed')
        }
      } catch (error) {
        toastError(messageOf(error, 'Upscale failed'))
      } finally {
        activeIds.current = []
        abortRef.current = null
        setIsRunning(false)
        setProgress(null)
      }
    },
    [onMissing],
  )

  const cancel = useCallback(async () => {
    abortRef.current?.abort()

    await Promise.all(
      activeIds.current.map((id) => {
        return cancelTool(id)
      }),
    ).catch(() => {
      return null
    })
  }, [])

  return { isRunning, progress, run: execute, cancel }
}

export interface UpscaleRunController extends UpscaleJob {
  isDialogOpen: boolean
  dialogModelId: string | null
  openDownload: (modelId: string) => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

/**
 * Starts upscale jobs and refreshes the matching feed when they finish.
 */
export function useUpscaleRun(): UpscaleRunController {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [dialogModelId, setDialogModelId] = useState<string | null>(null)
  const pending = useRef<UpscaleRunRequest[] | null>(null)

  const handleMissing = useCallback((requests: UpscaleRunRequest[]) => {
    pending.current = requests
    setDialogModelId(requests[0]?.modelId ?? null)
    setIsDialogOpen(true)
  }, [])

  const openDownload = useCallback((modelId: string) => {
    pending.current = null
    setDialogModelId(modelId)
    setIsDialogOpen(true)
  }, [])

  const job = useUpscaleJob(handleMissing)

  const handleModelReady = useCallback(() => {
    const requests = pending.current

    pending.current = null
    setIsDialogOpen(false)
    setDialogModelId(null)

    if (!isNil(requests)) {
      void job.run(requests)
    }
  }, [job])

  const handleDialogOpenChange = useCallback((isOpen: boolean) => {
    setIsDialogOpen(isOpen)

    if (!isOpen) {
      pending.current = null
      setDialogModelId(null)
    }
  }, [])

  return {
    ...job,
    isDialogOpen,
    dialogModelId,
    openDownload,
    onDialogOpenChange: handleDialogOpenChange,
    onModelReady: handleModelReady,
  }
}
