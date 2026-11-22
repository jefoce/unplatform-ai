'use client'

import { MediaStage } from '@/ui/MediaStage'

import { EditStage } from './edit-stage'
import { MaskCanvas } from './mask-canvas'
import { MaskChips } from './mask-chips'
import { MaskEditFooter } from './mask-edit-footer'
import type { MaskEditorState } from './mask-editor-state'
import { MaskRefPanel } from './mask-ref-panel'
import { MaskSegmentDialog } from './mask-segment-dialog'
import { MaskToolbar } from './mask-toolbar'
import { MaskVersionStrip } from './mask-version-strip'
import { RunWith } from './run-with'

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
    <div data-mask-editor className="relative flex size-full min-h-0 flex-col">
      <MediaStage backdrop={{ kind: 'image', src: editor.src }}>
        <EditStage
          imageSrc={editor.src}
          resetKey={editor.src}
          width={editor.width}
          height={editor.height}
          isPanMode={editor.isPanMode || editor.tool === 'hand'}
        >
          <MaskCanvas
            width={editor.width}
            height={editor.height}
            mask={editor.mask}
            tool={editor.tool}
            radius={editor.radius}
            hardness={editor.hardness}
            isPanMode={editor.isPanMode}
            redrawKey={editor.redrawKey}
            onStrokeMask={editor.onStrokeMask}
            onSegmentPoint={editor.onSegmentPoint}
            onSegmentBox={editor.onSegmentBox}
          />
        </EditStage>
      </MediaStage>

      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 rounded-2xl glass-control p-2">
        <MaskVersionStrip
          versions={editor.versions}
          selectedId={editor.versionId}
          onSelect={editor.onSelectVersion}
        />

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

        <RunWith {...editor.runWith} />

        <MaskEditFooter editor={editor} />
      </div>

      <MaskRefPanel refs={editor.refs} activeRegionIndex={activeRegionIndex} />

      <MaskSegmentDialog editor={editor} />
    </div>
  )
}
