'use client'

import { ToolDownloadDialogs } from './tool-download-dialogs'
import type { MattingRunController } from './use-matting-run'
import type { UpscaleRunController } from './use-upscale-run'

interface ToolsPillDialogsProps {
  upscale: UpscaleRunController
  matting: MattingRunController
}

/**
 * Download dialogs owned by the stage tool run controllers.
 */
export function ToolsPillDialogs(props: ToolsPillDialogsProps) {
  const { upscale, matting } = props

  return (
    <ToolDownloadDialogs
      isUpscaleOpen={upscale.isDialogOpen}
      upscaleModelId={upscale.dialogModelId}
      isMattingOpen={matting.isDialogOpen}
      mattingModelId={matting.dialogModelId}
      onUpscaleOpenChange={upscale.onDialogOpenChange}
      onUpscaleReady={upscale.onModelReady}
      onMattingOpenChange={matting.onDialogOpenChange}
      onMattingReady={matting.onModelReady}
    />
  )
}
