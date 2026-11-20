'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { ModelInstallView } from '@/core/models/model-types'
import type { ToolRole } from '@/core/tools/tool-types'
import { formatBytes } from '@/lib/format'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

import { DownloadProgress } from './download-progress'
import { ModelLicenseLink } from './model-license'
import { useModelReady } from './use-model-ready'

const DIALOG_TITLES = {
  upscale: 'Download upscaler',
  remove_background: 'Download background remover',
  segment: 'Download segmenter',
  mask_apply: 'Download mask tool',
  inpaint: 'Download mask runner',
  upscale_video: 'Download video upscaler',
  remove_background_video: 'Download video background remover',
} satisfies Record<ToolRole, string>

const SAVED_NOTE = 'Saved to ~/.unplatform-ai/models. You can delete it in Settings > Storage.'

interface DownloadDialogProps {
  model: ModelInstallView | null
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  onReady: () => void
  onStart: (id: string) => Promise<void>
  onCancel: (id: string) => Promise<void>
}

export function DownloadDialog(props: DownloadDialogProps) {
  const { model, isOpen } = props
  const [isStarting, setIsStarting] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useModelReady({
    state: model?.state ?? null,
    isOpen,
    onReady: props.onReady,
    onClose: props.onOpenChange,
  })

  if (isNil(model)) {
    return null
  }

  const title = DIALOG_TITLES[model.toolRole]
  const isActive = model.state === 'downloading' || model.state === 'verifying'
  const canDownload = model.state === 'absent' || model.state === 'failed'

  const handleDownload = async () => {
    setActionError(null)
    setIsStarting(true)

    try {
      await props.onStart(model.id)
    } catch (error) {
      setActionError(messageOf(error, 'Download failed'))
    } finally {
      setIsStarting(false)
    }
  }

  const handleCancel = async () => {
    if (!isActive) {
      props.onOpenChange(false)

      return
    }

    setActionError(null)
    setIsCancelling(true)

    try {
      await props.onCancel(model.id)
      props.onOpenChange(false)
    } catch (error) {
      setActionError(messageOf(error, 'Cancel failed'))
    } finally {
      setIsCancelling(false)
    }
  }

  return (
    <Modal
      open={isOpen}
      onOpenChange={props.onOpenChange}
      label={title}
      className="w-[min(440px,92vw)] p-5"
    >
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-fg">{title}</h2>
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-fg-2">
          <span>{model.title}</span>
          <span aria-hidden>·</span>
          <span>{formatBytes(model.totalBytes)}</span>
          <span aria-hidden>·</span>
          <ModelLicenseLink license={model.license} />
        </p>
        <p className="text-xxs/relaxed text-fg-3">{SAVED_NOTE}</p>
        <DownloadProgress model={model} actionError={actionError} />
        <div className="flex justify-end gap-2 pt-1">
          <Button size="sm" variant="ghost" loading={isCancelling} onClick={handleCancel}>
            Cancel
          </Button>
          {canDownload && (
            <Button size="sm" variant="primary" loading={isStarting} onClick={handleDownload}>
              Download
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
