'use client'

import { MaskChips } from './mask-chips'
import { MaskEditFooter } from './mask-edit-footer'
import type { MaskEditorState } from './mask-editor-state'
import { MaskToolbar } from './mask-toolbar'
import { MaskVersionStrip } from './mask-version-strip'
import { RunWith } from './run-with'

interface MaskActionBarProps {
  editor: MaskEditorState
}

/**
 * Area 4: region chips, the toolbar, the run target and the footer.
 */
export function MaskActionBar(props: MaskActionBarProps) {
  const { editor } = props
  const hasVersions = editor.versions.length >= 2

  return (
    <div
      data-mask-bar
      className="flex shrink-0 flex-col gap-2 rounded-xl border border-line bg-page-2/95 p-2"
    >
      {hasVersions && (
        <MaskVersionStrip
          versions={editor.versions}
          selectedId={editor.versionId}
          onSelect={editor.onSelectVersion}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <MaskChips
          slots={editor.maskSlots}
          canAdd={editor.canAddMask}
          canDelete={editor.canDeleteMask}
          onAdd={editor.onAddMask}
          onSelect={editor.onSelectMask}
          onDelete={editor.onDeleteMask}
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

        <div className="ml-auto">
          <RunWith {...editor.runWith} />
        </div>
      </div>

      <MaskEditFooter editor={editor} />
    </div>
  )
}
