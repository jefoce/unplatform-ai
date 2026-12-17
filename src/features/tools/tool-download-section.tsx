'use client'

import { DownloadModelsDialog } from './download-models-dialog'
import type { ToolModelDownload } from './use-tool-model-download'

interface ToolDownloadSectionProps {
  title: string
  download: ToolModelDownload
}

/**
 * Confirmation and download dialog for the packs one tool run needs.
 */
export function ToolDownloadSection(props: ToolDownloadSectionProps) {
  const { title, download } = props

  return (
    <DownloadModelsDialog
      title={title}
      models={download.models}
      isOpen={download.isDialogOpen}
      isDownloading={download.isDownloading}
      onOpenChange={download.close}
      onConfirm={download.confirm}
      onCancel={download.cancel}
      onRetryModel={download.retry}
    />
  )
}
