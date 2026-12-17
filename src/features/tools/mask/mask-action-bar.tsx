'use client'

import type { MaskEditorState } from './mask-editor-state'
import { MaskToolbar } from './mask-toolbar'

interface MaskActionBarProps {
  editor: MaskEditorState
}

function isMaskEditorReady(editor: MaskEditorState): boolean {
  return editor.isAreasReady && !editor.isLoading
}

/**
 * Toolbar row, full preview width, content centered under the stage.
 */
export function MaskActionBar(props: MaskActionBarProps) {
  const { editor } = props

  return (
    <div
      data-mask-bar
      data-mask-ready={String(isMaskEditorReady(editor))}
      className="flex w-full shrink-0 flex-wrap items-center justify-center gap-2"
    >
      <MaskToolbar editor={editor} />
    </div>
  )
}
