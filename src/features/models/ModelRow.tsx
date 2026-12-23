'use client'

import type { ModelInstallView } from '@/core/models/model-types'
import { formatBytes } from '@/lib/format'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'
import { confirmAction } from '@/ui/confirm'

import { ModelLicenseLink } from './ModelLicenseLink'
import { ModelStateLabel } from './ModelStateLabel'

interface ModelRowProps {
  model: ModelInstallView
  onDownload: (model: ModelInstallView) => void
  onDelete: (id: string) => Promise<void>
}

function ModelRow(props: ModelRowProps) {
  const { model } = props

  const deletion = useAsyncAction(async () => {
    await props.onDelete(model.id)
  })

  const handleDownload = () => {
    props.onDownload(model)
  }

  const handleDelete = (): void => {
    void confirmAction({
      title: `Delete ${model.title}?`,
      message: 'Frees the model file on disk. You can download it again.',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      tone: 'danger',
    }).then((isConfirmed) => {
      if (isConfirmed) {
        void deletion.run()
      }
    })
  }

  const isInstalled = model.state === 'installed'
  const isOutdated = model.state === 'outdated'
  const isActive = model.state === 'downloading' || model.state === 'verifying'
  const downloadLabel = isOutdated ? 'Update' : 'Download'

  return (
    <div
      data-model-row=""
      data-model-state={model.state}
      className="flex items-center gap-3 rounded-control border border-line px-3 py-2.5"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="flex min-w-0 items-baseline gap-1.5 text-xs font-semibold text-fg">
          <span className="truncate">{model.title}</span>
          <ModelStateLabel
            state={model.state}
            downloadingText={`${formatBytes(model.bytesOnDisk)} of ${formatBytes(model.totalBytes)}`}
            className="font-normal text-fg-3"
          />
        </p>
        <p className="flex items-center gap-1.5 text-xxs text-fg-2">
          <span data-model-size="">{formatBytes(model.totalBytes)}</span>
          <span aria-hidden>·</span>
          <ModelLicenseLink url={model.license.url} label={model.license.id} />
        </p>
      </div>
      {!isActive && !isInstalled && (
        <Button size="sm" variant="soft" onClick={handleDownload}>
          {downloadLabel}
        </Button>
      )}
      {isInstalled && (
        <Button size="sm" variant="danger" loading={deletion.isRunning} onClick={handleDelete}>
          Delete
        </Button>
      )}
    </div>
  )
}

export { ModelRow }
