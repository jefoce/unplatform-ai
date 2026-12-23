'use client'

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import useSWR from 'swr'

import type { ModelInstallView } from '@/core/models/model-types'
import { useModelDownload } from '@/features/models/use-model-download'
import { SYSTEM_CAPABILITIES_KEY } from '@/lib/api/swr-keys'
import { fetchSystemCapabilities } from '@/lib/api/system'
import { toastError } from '@/lib/notify'

import { clearToolActivity, setToolActivity, type ToolActivityOwner } from './tool-activity-store'

interface UseToolModelDownloadParams {
  owner?: ToolActivityOwner
}

interface CheckParams {
  modelIds: string[]
  onReady: () => void
}

export interface ToolModelDownload {
  isDialogOpen: boolean
  isDownloading: boolean
  models: ModelInstallView[]
  check: (params: CheckParams) => void
  openFor: (modelIds: string[], onReady?: () => void) => void
  close: () => void
  confirm: () => void
  cancel: () => void
  retry: (modelId: string) => void
}

function isInstalled(model: ModelInstallView): boolean {
  return model.state === 'installed'
}

function modelsFor(models: ModelInstallView[], ids: string[]): ModelInstallView[] {
  return ids
    .map((id) => {
      return models.find((model) => {
        return model.id === id
      })
    })
    .filter((model): model is ModelInstallView => {
      return !isNil(model)
    })
}

function idsOf(models: ModelInstallView[]): string[] {
  return models.map((model) => {
    return model.id
  })
}

function missingOf(models: ModelInstallView[], ids: string[]): string[] {
  return ids.filter((id) => {
    const model = models.find((entry) => {
      return entry.id === id
    })

    return !isNil(model) && !isInstalled(model)
  })
}

interface ReadyWhenDoneParams {
  isStarted: boolean
  isDone: boolean
  readyRef: RefObject<(() => void) | null>
}

function useReadyWhenDone(params: ReadyWhenDoneParams): void {
  const { isStarted, isDone, readyRef } = params

  useEffect(() => {
    if (!isStarted || !isDone) {
      return
    }

    const ready = readyRef.current

    readyRef.current = null

    if (!isNil(ready)) {
      ready()
    }
  }, [isStarted, isDone, readyRef])
}

function downloadPercentOf(models: ModelInstallView[]): number {
  const total = models.reduce((sum, model) => {
    return sum + model.totalBytes
  }, 0)

  if (total <= 0) {
    return 0
  }

  const done = models.reduce((sum, model) => {
    return sum + model.bytesOnDisk
  }, 0)

  return Math.round((done / total) * 100)
}

interface DownloadActivityParams {
  owner: ToolActivityOwner | undefined
  isStarted: boolean
  isDone: boolean
  needed: ModelInstallView[]
}

function useDownloadActivity(params: DownloadActivityParams): void {
  const { owner, isStarted, isDone, needed } = params
  const percent = downloadPercentOf(needed)
  const toolKind = owner?.toolKind ?? null
  const recordId = owner?.recordId ?? null

  // Callers pass a fresh owner object on every render, so key the effect on its fields.
  // Otherwise an unrelated rerender clears the failed run activity.
  useEffect(() => {
    if (isNil(toolKind) || isNil(recordId)) {
      return
    }

    const activityOwner = { toolKind, recordId }

    if (!isStarted || isDone) {
      clearToolActivity(activityOwner)

      return
    }

    setToolActivity({
      ...activityOwner,
      activity: { phase: 'downloading', percent, updatedAt: Date.now() },
    })
  }, [toolKind, recordId, isStarted, isDone, percent])
}

/**
 * Model gate shared by the tool panels.
 * Checks the needed packs before a run, downloads what is missing and starts
 * the run once every pack is installed.
 */
export function useToolModelDownload(params: UseToolModelDownloadParams = {}): ToolModelDownload {
  const { owner } = params
  const controller = useModelDownload()
  const { data: capabilities } = useSWR(SYSTEM_CAPABILITIES_KEY, fetchSystemCapabilities)
  const [neededIds, setNeededIds] = useState<string[]>([])
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isStarted, setIsStarted] = useState(false)
  const readyRef = useRef<(() => void) | null>(null)

  const needed = modelsFor(controller.models, neededIds)
  const isDone = !isEmpty(needed) && needed.every(isInstalled)

  useReadyWhenDone({ isStarted, isDone, readyRef })
  useDownloadActivity({ owner, isStarted, isDone, needed })

  const openFor = useCallback((modelIds: string[], onReady?: () => void) => {
    readyRef.current = onReady ?? null
    setIsStarted(false)
    setNeededIds(modelIds)
    setIsDialogOpen(true)
  }, [])

  const check = useCallback(
    (params: CheckParams) => {
      // The capability is unknown while loading. Let the server answer then.
      if (capabilities?.mockTools !== false) {
        params.onReady()

        return
      }

      const missingIds = missingOf(controller.models, params.modelIds)

      if (isEmpty(missingIds)) {
        params.onReady()

        return
      }

      openFor(missingIds, params.onReady)
    },
    [capabilities, controller.models, openFor],
  )

  const close = useCallback(() => {
    readyRef.current = null
    setIsDialogOpen(false)
  }, [])

  const confirm = useCallback(() => {
    const ids = idsOf(needed)

    setIsStarted(true)

    void Promise.all(ids.map(controller.start)).catch((error: unknown) => {
      toastError(error, 'Could not start the model download')
    })
  }, [controller, needed])

  const retry = useCallback(
    (modelId: string) => {
      setIsStarted(true)

      void controller.start(modelId).catch((error: unknown) => {
        toastError(error, 'Could not start the model download')
      })
    },
    [controller],
  )

  const cancel = useCallback(() => {
    const ids = idsOf(needed)

    readyRef.current = null
    setIsStarted(false)
    setNeededIds([])
    setIsDialogOpen(false)

    void Promise.all(
      ids.map((id) => {
        return controller.cancel(id).catch(() => {
          return null
        })
      }),
    )
  }, [controller, needed])

  return {
    isDialogOpen: isDialogOpen && !isDone,
    isDownloading: isStarted && !isDone,
    models: needed,
    check,
    openFor,
    close,
    confirm,
    cancel,
    retry,
  }
}
