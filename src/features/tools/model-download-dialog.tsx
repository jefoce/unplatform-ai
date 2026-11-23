'use client'

import { isNil } from 'lodash-es'

import type { ToolRole } from '@/core/tools/tool-types'
import { DownloadDialog } from '@/features/models/download-dialog'
import { useModelDownload } from '@/features/models/use-model-download'

interface ModelDownloadDialogProps {
  role: ToolRole
  modelId: string | null
  onOpenChange: (isOpen: boolean) => void
  onReady: () => void
}

/**
 * Loads one model pack row for a tool role and hands it to the shared dialog.
 */
export function ModelDownloadDialog(props: ModelDownloadDialogProps) {
  const { role, modelId } = props
  const download = useModelDownload()

  const model =
    download.models.find((entry) => {
      if (!isNil(modelId)) {
        return entry.id === modelId
      }

      return entry.toolRole === role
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
