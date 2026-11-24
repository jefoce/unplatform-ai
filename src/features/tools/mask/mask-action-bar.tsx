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
    <div
      data-mask-bar
      className="flex w-full shrink-0 flex-wrap items-center justify-start gap-2 rounded-xl border border-line bg-page-2/95 p-2"
    >
      <MaskToolbar
        mode={editor.mode}
        tool={editor.tool}
        radius={editor.radius}
        hardness={editor.hardness}
        growStep={editor.growStep}
        featherStep={editor.featherStep}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        segmentSources={editor.segmentSources}
        segmentSelectedKey={editor.segmentSelectedKey}
        onSelectSegmentModel={editor.onSelectSegmentModel}
        onSegmentDownload={editor.onSegmentDownload}
        onToolChange={editor.onToolChange}
        onRadiusChange={editor.onRadiusChange}
        onHardnessChange={editor.onHardnessChange}
        onInvert={editor.onInvert}
        onGrow={editor.onGrow}
        onShrink={editor.onShrink}
        onFeather={editor.onFeather}
        onClear={editor.onClear}
        onUndo={editor.onUndo}
        onRedo={editor.onRedo}
      />
    </div>
  )
}
