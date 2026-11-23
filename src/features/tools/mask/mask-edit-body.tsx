'use client'

import { MaskEditFooter } from './mask-edit-footer'
import { MaskEditStage } from './mask-edit-stage'
import { MaskEditorPanel } from './mask-editor-panel'
import type { MaskEditorState } from './mask-editor-state'
import { MaskRefPanel } from './mask-ref-panel'
import { MaskSegmentDialog } from './mask-segment-dialog'
import { MaskToolbar } from './mask-toolbar'
import { MaskVersionStrip } from './mask-version-strip'

interface MaskEditBodyProps {
  editor: MaskEditorState
}

export function MaskEditBody(props: MaskEditBodyProps) {
  const { editor } = props

  const activeOffset = editor.maskSlots.findIndex((slot) => {
    return slot.id === editor.activeMaskId
  })

  const activeRegionIndex = activeOffset < 0 ? 1 : activeOffset + 1

  return (
    <div data-mask-editor className="relative flex size-full min-h-0 flex-col gap-2">
      <header className="flex shrink-0 items-center justify-between gap-2 pr-7 pl-1">
        <p className="min-w-0 truncate text-xs text-fg-2">{`Editing ${editor.versionLabel}`}</p>
        <span
          data-mask-tag
          className="shrink-0 rounded-md bg-accent/15 px-2 py-0.5 text-xxs font-semibold tracking-wide text-accent uppercase"
        >
          MASK
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-2 compact:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <MaskEditStage editor={editor} activeRegionIndex={activeRegionIndex} />

          <MaskVersionStrip
            versions={editor.versions}
            selectedId={editor.versionId}
            onSelect={editor.onSelectVersion}
          />

          <MaskToolbar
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

        <MaskEditorPanel editor={editor} />
      </div>

      <MaskEditFooter editor={editor} />

      <MaskRefPanel refs={editor.refs} activeRegionIndex={activeRegionIndex} />

      <MaskSegmentDialog editor={editor} />
    </div>
  )
}
