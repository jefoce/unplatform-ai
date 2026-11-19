'use client'

import type { ModelInstallView } from '@/core/models/model-types'
import { formatBytes } from '@/lib/format'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

import { ModelLicenseLink } from './model-license'

interface ModelRowProps {
  model: ModelInstallView
  onDownload: (model: ModelInstallView) => void
  onDelete: (id: string) => Promise<void>
}

function stateText(model: ModelInstallView): string {
  if (model.state === 'downloading') {
    return `${formatBytes(model.bytesOnDisk)} of ${formatBytes(model.totalBytes)}`
  }

  if (model.state === 'verifying') {
    return 'Verifying'
  }

  if (model.state === 'installed') {
    return 'Installed'
  }

  if (model.state === 'failed') {
    return 'Failed'
  }

  return 'Not installed'
}

function ModelRow(props: ModelRowProps) {
  const { model } = props

  const deletion = useAsyncAction(async () => {
    await props.onDelete(model.id)
  })

  const handleDownload = () => {
    props.onDownload(model)
  }

  const isInstalled = model.state === 'installed'
  const isActive = model.state === 'downloading' || model.state === 'verifying'

  return (
    <div
      data-model-row=""
      data-model-state={model.state}
      className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="truncate text-xs font-semibold text-fg">{model.title}</p>
        <p className="flex items-center gap-1.5 text-xxs text-fg-2">
          <span data-model-size="">{formatBytes(model.totalBytes)}</span>
          <span aria-hidden>·</span>
          <ModelLicenseLink license={model.license} />
        </p>
      </div>
      <p className="shrink-0 text-xxs text-fg-2">{stateText(model)}</p>
      {!isActive && !isInstalled && (
        <Button size="sm" variant="outline" onClick={handleDownload}>
          Download
        </Button>
      )}
      {isInstalled && (
        <Button size="sm" variant="danger" loading={deletion.isRunning} onClick={deletion.run}>
          Delete
        </Button>
      )}
    </div>
  )
}

export { ModelRow }
