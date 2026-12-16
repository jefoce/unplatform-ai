'use client'

import { useCallback, useState } from 'react'
import { isNil } from 'lodash-es'

import type { CleanUpEngineId } from '@/core/tools/clean-up'
import { modelDownloadError } from '@/features/models/download-progress'

import type { MaskEditorTarget } from '../mask/use-mask-target'
import type { ToolModelDownload } from '../use-tool-model-download'
import type { CleanUpPreviewResult } from './clean-up-preview-state'
import { useCleanUpPending } from './use-clean-up-pending'
import type { MissingModelParams, RunCleanUpPreviewParams } from './use-clean-up-preview-run'

interface UseCleanUpReplayParams {
  target: MaskEditorTarget | null
  engine: CleanUpEngineId | null
  isModelInstalled: boolean
  current: CleanUpPreviewResult | null
  width: number
  height: number
  download: ToolModelDownload
  run: (params: RunCleanUpPreviewParams) => Promise<void>
  showError: (cause: unknown) => void
  getBase: () => string | null
}

export interface CleanUpReplayState {
  hint: string | null
  onEditEnd: (mask: Uint8Array) => void
  onDownloadCancel: () => void
  onMissingModel: (params: MissingModelParams) => void
  cancelPendingEdit: () => void
}

interface CancelNotice {
  engine: CleanUpEngineId
}

interface PendingHintParams {
  isModelInstalled: boolean
  failureReason: string | null
  isCancelActive: boolean
}

interface PendingHintSourceParams {
  download: ToolModelDownload
  engine: CleanUpEngineId | null
  cancelNotice: CancelNotice | null
}

interface PendingHintSource {
  failureReason: string | null
  isCancelActive: boolean
}

function pendingHintOf(params: PendingHintParams): string | null {
  const { isModelInstalled, failureReason, isCancelActive } = params

  if (isModelInstalled) {
    return null
  }

  if (!isNil(failureReason)) {
    return failureReason
  }

  if (isCancelActive) {
    return 'Download cancelled'
  }

  return 'Download the model to apply'
}

function pendingHintSourceOf(params: PendingHintSourceParams): PendingHintSource {
  const { download, engine, cancelNotice } = params

  const failedModel = download.models.find((model) => {
    return model.state === 'failed'
  })

  let failureReason: string | null = null

  if (!isNil(failedModel)) {
    failureReason = modelDownloadError(failedModel)
  }

  const isCancelActive =
    !isNil(cancelNotice) &&
    cancelNotice.engine === engine &&
    !download.isDialogOpen &&
    !download.isDownloading

  return { failureReason, isCancelActive }
}

/**
 * Keeps a missing-model preview pending, explains the download state and
 * replays the stroke once the model installs.
 */
export function useCleanUpReplay(params: UseCleanUpReplayParams): CleanUpReplayState {
  const { download, engine, isModelInstalled } = params
  const { onEditEnd, onMissingModel, cancelPendingEdit, hasPending } = useCleanUpPending(params)
  const [cancelNotice, setCancelNotice] = useState<CancelNotice | null>(null)

  const handleEditEnd = useCallback(
    (mask: Uint8Array): void => {
      setCancelNotice(null)
      onEditEnd(mask)
    },
    [onEditEnd],
  )

  const handleMissingModel = useCallback(
    (missing: MissingModelParams): void => {
      setCancelNotice(null)
      onMissingModel(missing)
    },
    [onMissingModel],
  )

  const onDownloadCancel = useCallback((): void => {
    const isPending = hasPending()

    download.cancel()

    if (!isNil(engine) && isPending) {
      setCancelNotice({ engine })

      return
    }

    setCancelNotice(null)
  }, [download, engine, hasPending])

  const source = pendingHintSourceOf({ download, engine, cancelNotice })

  const hint = pendingHintOf({
    isModelInstalled,
    failureReason: source.failureReason,
    isCancelActive: source.isCancelActive,
  })

  return {
    hint,
    onEditEnd: handleEditEnd,
    onDownloadCancel,
    onMissingModel: handleMissingModel,
    cancelPendingEdit,
  }
}
