'use client'

import { isEmpty } from 'lodash-es'

import type { ModelInstallView } from '@/core/models/model-types'
import { formatBytes } from '@/lib/format'
import { Modal } from '@/ui/Modal'
import { ProgressBar } from '@/ui/ProgressBar'

import { DownloadDialogActions } from './download-dialog-actions'
import { DownloadModelConfirmRow } from './download-model-confirm-row'
import { DownloadModelRow } from './download-model-row'

interface DownloadModelsDialogProps {
  title: string
  models: ModelInstallView[]
  isOpen: boolean
  isDownloading: boolean
  onOpenChange: (isOpen: boolean) => void
  onConfirm: () => void
  onCancel: () => void
  onRetryModel: (modelId: string) => void
}

function totalBytesOf(models: ModelInstallView[]): number {
  return models.reduce((total, model) => {
    return total + model.totalBytes
  }, 0)
}

function downloadedBytesOf(models: ModelInstallView[]): number {
  return models.reduce((total, model) => {
    return total + Math.min(model.bytesOnDisk, model.totalBytes)
  }, 0)
}

function totalRatioOf(models: ModelInstallView[]): number {
  const total = totalBytesOf(models)

  if (total <= 0) {
    return 0
  }

  return Math.min(1, downloadedBytesOf(models) / total)
}

function totalLabelOf(models: ModelInstallView[], isDownloading: boolean): string {
  if (!isDownloading) {
    return formatBytes(totalBytesOf(models))
  }

  return `${formatBytes(downloadedBytesOf(models))} of ${formatBytes(totalBytesOf(models))}`
}

/**
 * Confirmation for the packs one tool run needs.
 * After confirm the same dialog tracks each pack and closes when all are installed.
 */
export function DownloadModelsDialog(props: DownloadModelsDialogProps) {
  const { title, models, isOpen, isDownloading } = props
  const hasModels = !isEmpty(models)
  const totalLabel = totalLabelOf(models, isDownloading)

  const handleOpenChange = (isNextOpen: boolean) => {
    // Escape and outside clicks must not drop a running download.
    if (!isNextOpen && isDownloading) {
      return
    }

    props.onOpenChange(isNextOpen)
  }

  return (
    <Modal
      open={isOpen}
      onOpenChange={handleOpenChange}
      label={title}
      className="w-[min(440px,92vw)] p-5"
    >
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-fg">{title}</h2>

        {isDownloading && (
          <ul className="space-y-3">
            {models.map((model) => {
              return <DownloadModelRow key={model.id} model={model} onRetry={props.onRetryModel} />
            })}
          </ul>
        )}

        {!isDownloading && (
          <ul className="space-y-2">
            {models.map((model) => {
              return <DownloadModelConfirmRow key={model.id} model={model} />
            })}
          </ul>
        )}

        <div className="space-y-2 border-t border-line pt-3">
          {isDownloading && (
            <ProgressBar value={totalRatioOf(models)} label="Total download progress" />
          )}

          <div className="flex items-center justify-between text-xs">
            <span className="text-fg-2">Total</span>
            <span data-download-total className="font-semibold text-fg tabular-nums">
              {totalLabel}
            </span>
          </div>
        </div>

        {!isDownloading && (
          <p className="text-xxs/relaxed text-fg-3">
            Saved to ~/.unplatform-ai/models. You can delete it in Settings &gt; Storage.
          </p>
        )}

        <DownloadDialogActions
          isDownloading={isDownloading}
          hasModels={hasModels}
          onCancel={props.onCancel}
          onConfirm={props.onConfirm}
        />
      </div>
    </Modal>
  )
}
