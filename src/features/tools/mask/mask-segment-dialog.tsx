'use client'

import type { MaskEditorState } from './mask-editor-state'
import { SegmentDownloadDialog } from './segment-download-dialog'

interface MaskSegmentDialogProps {
  editor: MaskEditorState
}

/**
 * Download prompt for the segmentation model, rendered only when it is open.
 */
export function MaskSegmentDialog(props: MaskSegmentDialogProps) {
  const { editor } = props

  if (!editor.isSegmentDialogOpen) {
    return null
  }

  return (
    <SegmentDownloadDialog
      modelId={editor.segmentDialogModelId}
      onOpenChange={editor.onSegmentDialogOpenChange}
      onReady={editor.onSegmentModelReady}
    />
  )
}
