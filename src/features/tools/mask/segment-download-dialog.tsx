'use client'

import { isNil } from 'lodash-es'

import { DownloadDialog } from '@/features/models/download-dialog'
import { useModelDownload } from '@/features/models/use-model-download'

interface SegmentDownloadDialogProps {
  onOpenChange: (isOpen: boolean) => void
  onReady: () => void
}

/**
 * Loads the segmenter pack row and hands it to the shared download dialog.
 */
export function SegmentDownloadDialog(props: SegmentDownloadDialogProps) {
  const download = useModelDownload()

  const model =
    download.models.find((entry) => {
      return entry.toolRole === 'segment'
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
