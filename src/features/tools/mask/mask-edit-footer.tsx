'use client'

import { MaskEditActions } from './mask-edit-actions'
import type { MaskEditorState } from './mask-editor-state'
import { closeMaskEditor } from './mask-editor-store'

interface MaskEditFooterProps {
  editor: MaskEditorState
}

/**
 * Footer actions for the record and prompt box mask modes.
 */
export function MaskEditFooter(props: MaskEditFooterProps) {
  const { editor } = props

  return (
    <MaskEditActions
      width={editor.width}
      height={editor.height}
      label={editor.versionLabel}
      isApplying={editor.isApplying}
      canApply={editor.canApply}
      canExport={editor.canExport}
      onCancel={closeMaskEditor}
      onApply={editor.onApply}
      onExport={editor.onExport}
    />
  )
}
