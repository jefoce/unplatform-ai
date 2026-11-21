'use client'

import { isNil } from 'lodash-es'

import { DownloadDialog } from '@/features/models/download-dialog'
import { useModelDownload } from '@/features/models/use-model-download'

interface MattingDownloadDialogProps {
  modelId: string | null
  onOpenChange: (isOpen: boolean) => void
  onReady: () => void
}

/**
 * Loads one background remover pack row and hands it to the shared dialog.
 */
export function MattingDownloadDialog(props: MattingDownloadDialogProps) {
  const download = useModelDownload()

  const model =
    download.models.find((entry) => {
      if (!isNil(props.modelId)) {
        return entry.id === props.modelId
      }

      return entry.toolRole === 'remove_background'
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
