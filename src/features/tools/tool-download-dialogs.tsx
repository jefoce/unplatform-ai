'use client'

import { MattingDownloadDialog } from './matting-download-dialog'
import { UpscaleDownloadDialog } from './upscale-download-dialog'

interface ToolDownloadDialogsProps {
  isUpscaleOpen: boolean
  isMattingOpen: boolean
  onUpscaleOpenChange: (isOpen: boolean) => void
  onUpscaleReady: () => void
  onMattingOpenChange: (isOpen: boolean) => void
  onMattingReady: () => void
}

/**
 * Download dialogs for the built-in upscale and background remover packs.
 */
export function ToolDownloadDialogs(props: ToolDownloadDialogsProps) {
  const { isUpscaleOpen, isMattingOpen } = props

  return (
    <>
      {isUpscaleOpen && (
        <UpscaleDownloadDialog
          onOpenChange={props.onUpscaleOpenChange}
          onReady={props.onUpscaleReady}
        />
      )}
      {isMattingOpen && (
        <MattingDownloadDialog
          onOpenChange={props.onMattingOpenChange}
          onReady={props.onMattingReady}
        />
      )}
    </>
  )
}
