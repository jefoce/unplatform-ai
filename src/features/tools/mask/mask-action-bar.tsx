'use client'

import type { MaskEditorState } from './mask-editor-state'
import { MaskToolbar } from './mask-toolbar'

interface MaskActionBarProps {
  editor: MaskEditorState
}

/**
 * Toolbar row, full modal width, content left aligned.
 */
export function MaskActionBar(props: MaskActionBarProps) {
  const { editor } = props

  return (
    <div data-mask-bar className="flex w-full shrink-0 flex-wrap items-center justify-start gap-2">
      <MaskToolbar editor={editor} />
    </div>
  )
}
