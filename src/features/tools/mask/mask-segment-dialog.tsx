'use client'

import { ModelDownloadDialog } from '../model-download-dialog'
import type { MaskEditorState } from './mask-editor-state'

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
    <ModelDownloadDialog
      role="segment"
      modelId={editor.segmentDialogModelId}
      onOpenChange={editor.onSegmentDialogOpenChange}
      onReady={editor.onSegmentModelReady}
    />
  )
}
