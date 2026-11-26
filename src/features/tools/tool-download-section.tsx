'use client'

import { DownloadModelsDialog } from './download-models-dialog'
import { ToolDownloadProgress } from './tool-download-progress'
import type { ToolModelDownload } from './use-tool-model-download'

interface ToolDownloadSectionProps {
  title: string
  download: ToolModelDownload
}

/**
 * Dialog and in-panel progress for the packs one tool run needs.
 */
export function ToolDownloadSection(props: ToolDownloadSectionProps) {
  const { title, download } = props

  return (
    <>
      <DownloadModelsDialog
        title={title}
        models={download.models}
        isOpen={download.isDialogOpen}
        onOpenChange={download.close}
        onConfirm={download.confirm}
      />

      {download.isDownloading && (
        <ToolDownloadProgress models={download.models} onCancel={download.cancel} />
      )}
    </>
  )
}
