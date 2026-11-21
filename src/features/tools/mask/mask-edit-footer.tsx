'use client'

import { MaskEditActions } from './mask-edit-actions'
import type { MaskEditorState } from './mask-editor-state'
import { closeMaskEditor } from './mask-editor-store'

interface MaskEditFooterProps {
  editor: MaskEditorState
}

/**
 * Footer actions for the record and generator mask modes.
 */
export function MaskEditFooter(props: MaskEditFooterProps) {
  const { editor } = props

  return (
    <MaskEditActions
      width={editor.width}
      height={editor.height}
      label={editor.versionLabel}
      isCutting={editor.isCutting}
      canCutout={editor.canCutout}
      canExport={editor.canExport}
      isGeneratorMode={editor.isGeneratorMode}
      generateReason={editor.generateReason}
      canGenerate={editor.canGenerate}
      isGenerating={editor.isGenerating}
      onCancel={closeMaskEditor}
      onCutout={editor.onCutout}
      onGenerate={editor.onGenerate}
      onExport={editor.onExport}
    />
  )
}
