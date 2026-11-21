'use client'

import { isNil } from 'lodash-es'

import { DownloadDialog } from '@/features/models/download-dialog'
import { useModelDownload } from '@/features/models/use-model-download'

interface UpscaleDownloadDialogProps {
  modelId: string | null
  onOpenChange: (isOpen: boolean) => void
  onReady: () => void
}

/**
 * Loads one upscaler pack row and hands it to the shared download dialog.
 */
export function UpscaleDownloadDialog(props: UpscaleDownloadDialogProps) {
  const download = useModelDownload()

  const model =
    download.models.find((entry) => {
      if (!isNil(props.modelId)) {
        return entry.id === props.modelId
      }

      return entry.toolRole === 'upscale'
    }) ?? null

  if (isNil(model)) {
    return null
  }

  return (
    <DownloadDialog
      model={model}
      isOpen
      onOpenChange={props.onOpenChange}
      onReady={props.onReady}
      onStart={download.start}
      onCancel={download.cancel}
    />
  )
}
