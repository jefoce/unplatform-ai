'use client'

import type { ModelInstallView } from '@/core/models/model-types'
import { ModelLicenseLink } from '@/features/models/model-license'
import { formatBytes } from '@/lib/format'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

interface DownloadModelsDialogProps {
  title: string
  models: ModelInstallView[]
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onConfirm: () => void
}

function totalBytesOf(models: ModelInstallView[]): number {
  return models.reduce((total, model) => {
    return total + model.totalBytes
  }, 0)
}

/**
 * Confirmation for the packs one tool run needs.
 * Shows every model with its size and license, then starts the download.
 */
export function DownloadModelsDialog(props: DownloadModelsDialogProps) {
  const { title, models, isOpen } = props
  const hasModels = models.length > 0

  const handleCancel = () => {
    props.onOpenChange(false)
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

        <ul className="space-y-2">
          {models.map((model) => {
            return (
              <li key={model.id} data-download-model={model.id} className="space-y-0.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs text-fg">{model.title}</span>
                  <span className="text-xs text-fg-2 tabular-nums">
                    {formatBytes(model.totalBytes)}
                  </span>
                </div>
                <p className="flex flex-wrap items-center gap-1.5 text-xxs text-fg-3">
                  <span>{model.id}</span>
                  <span aria-hidden>·</span>
                  <ModelLicenseLink license={model.license} />
                </p>
              </li>
            )
          })}
        </ul>

        <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
          <span className="text-fg-2">Total</span>
          <span data-download-total className="font-semibold text-fg tabular-nums">
            {formatBytes(totalBytesOf(models))}
          </span>
        </div>

        <p className="text-xxs/relaxed text-fg-3">
          Saved to ~/.unplatform-ai/models. You can delete it in Settings &gt; Storage.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <Button size="footer" variant="soft" onClick={handleCancel}>
            Cancel
          </Button>
          <Button
            size="footer"
            variant="primary"
            data-download-run
            disabled={!hasModels}
            onClick={props.onConfirm}
          >
            Download and run
          </Button>
        </div>
      </div>
    </Modal>
  )
}
