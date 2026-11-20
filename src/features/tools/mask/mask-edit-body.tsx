'use client'

import { isNil } from 'lodash-es'

import { MediaStage } from '@/ui/MediaStage'

import { EditStage } from './edit-stage'
import { MaskCanvas } from './mask-canvas'
import { MaskEditActions } from './mask-edit-actions'
import { closeMaskEditor } from './mask-editor-store'
import { MaskToolbar } from './mask-toolbar'
import { MaskVersionStrip } from './mask-version-strip'
import type { MaskEditorState } from './use-mask-editor'

interface MaskEditBodyProps {
  editor: MaskEditorState
}

export function MaskEditBody(props: MaskEditBodyProps) {
  const { editor } = props

  const canSave =
    !isNil(editor.mask) && !isNil(editor.versionId) && editor.width > 0 && editor.height > 0

  return (
    <div data-mask-editor className="relative size-full min-h-0">
      <MediaStage backdrop={{ kind: 'image', src: editor.src }}>
        <EditStage resetKey={editor.src}>
          <MaskCanvas
            src={editor.src}
            maskSrc={editor.maskSrc}
            width={editor.width}
            height={editor.height}
            mask={editor.mask}
            tool={editor.tool}
            radius={editor.radius}
            hardness={editor.hardness}
            onMaskLoaded={editor.onMaskLoaded}
            onCommit={editor.onCommit}
          />
        </EditStage>
      </MediaStage>

      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 rounded-2xl bg-page-2/95 p-2 shadow-[0_0_0_1px_var(--color-line)]">
        <MaskVersionStrip
          versions={editor.versions}
          selectedId={editor.versionId}
          onSelect={editor.onSelectVersion}
        />

        {editor.tool === 'segment' && (
          <p className="rounded-lg border border-line bg-page-2 px-3 py-1.5 text-xs text-fg-2">
            Segment needs point prompts. Use brush or erase until the segment model lands.
          </p>
        )}

        <MaskToolbar
          tool={editor.tool}
          radius={editor.radius}
          hardness={editor.hardness}
          growStep={editor.growStep}
          featherStep={editor.featherStep}
          canUndo={editor.canUndo}
          canRedo={editor.canRedo}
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

        <MaskEditActions
          width={editor.width}
          height={editor.height}
          label={editor.versionLabel}
          isSaving={editor.isSaving}
          canSave={canSave}
          onCancel={closeMaskEditor}
          onSave={editor.onSave}
        />
      </div>
    </div>
  )
}
