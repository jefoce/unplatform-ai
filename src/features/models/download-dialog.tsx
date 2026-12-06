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
import { ModelLicenseNotice } from './model-license-notice'
import { useModelReady } from './use-model-ready'

const DIALOG_TITLES = {
  upscale: 'Download upscaler',
  remove_background: 'Download background remover',
  segment: 'Download segmenter',
  mask_apply: 'Download mask tool',
  inpaint: 'Download mask runner',
  upscale_video: 'Download video upscaler',
  remove_background_video: 'Download video background remover',
  clean_up: 'Download clean up model',
  restore: 'Download restore model',
  blur_background: 'Download background blur model',
  smooth_motion: 'Download smooth motion model',
} satisfies Record<ToolRole, string>

const SAVED_NOTE = 'Saved to ~/.unplatform-ai/models. You can delete it in Settings > Storage.'

/**
 * Dialog title for one built-in model. A model without a tool role still opens.
 */
function downloadTitle(model: ModelInstallView): string {
  if (isNil(model.toolRole)) {
    return `Download model ${model.id}`
  }

  return `${DIALOG_TITLES[model.toolRole]} ${model.id}`
}

interface DownloadDialogProps {
  model: ModelInstallView | null
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  onReady: () => void
  onStart: (id: string) => Promise<void>
  onCancel: (id: string) => Promise<void>
}

interface DownloadActionsParams {
  model: ModelInstallView | null
  onStart: (id: string) => Promise<void>
  onCancel: (id: string) => Promise<void>
  onOpenChange: (open: boolean) => void
}

function useDownloadActions(params: DownloadActionsParams) {
  const { model, onStart, onCancel, onOpenChange } = params
  const [isStarting, setIsStarting] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const handleDownload = async () => {
    if (isNil(model)) {
      return
    }

    setActionError(null)
    setIsStarting(true)

    try {
      await onStart(model.id)
    } catch (error) {
      setActionError(messageOf(error, 'Download failed'))
    } finally {
      setIsStarting(false)
    }
  }

  const handleCancel = async () => {
    if (isNil(model)) {
      onOpenChange(false)

      return
    }

    const isActive = model.state === 'downloading' || model.state === 'verifying'

    if (!isActive) {
      onOpenChange(false)

      return
    }

    setActionError(null)
    setIsCancelling(true)

    try {
      await onCancel(model.id)
      onOpenChange(false)
    } catch (error) {
      setActionError(messageOf(error, 'Cancel failed'))
    } finally {
      setIsCancelling(false)
    }
  }

  return { isStarting, isCancelling, actionError, handleDownload, handleCancel }
}

export function DownloadDialog(props: DownloadDialogProps) {
  const { model, isOpen } = props

  useModelReady({
    state: model?.state ?? null,
    isOpen,
    onReady: props.onReady,
    onClose: props.onOpenChange,
  })

  const actions = useDownloadActions({
    model,
    onStart: props.onStart,
    onCancel: props.onCancel,
    onOpenChange: props.onOpenChange,
  })

  if (isNil(model)) {
    return null
  }

  const title = downloadTitle(model)
  const floorBytes = model.floor * 1024 * 1024
  const canDownload = model.state === 'absent' || model.state === 'failed'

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
          <span>{model.id}</span>
          <span aria-hidden>·</span>
          <span>{formatBytes(model.totalBytes)}</span>
          <span aria-hidden>·</span>
          <ModelLicenseLink url={model.license.url} label={model.license.id} />
        </p>
        {!isNil(model.licenseNotice) && <ModelLicenseNotice notice={model.licenseNotice} />}
        {floorBytes > 0 && (
          <p data-model-floor className="text-xxs text-fg-3">
            Needs {formatBytes(floorBytes)} of free memory
          </p>
        )}
        <p className="text-xxs/relaxed text-fg-3">{SAVED_NOTE}</p>
        <DownloadProgress model={model} actionError={actions.actionError} />
        <div className="flex justify-end gap-2 pt-1">
          <Button
            size="footer"
            variant="soft"
            loading={actions.isCancelling}
            onClick={actions.handleCancel}
          >
            Cancel
          </Button>
          {canDownload && (
            <Button
              size="footer"
              variant="primary"
              loading={actions.isStarting}
              onClick={actions.handleDownload}
            >
              Download
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
