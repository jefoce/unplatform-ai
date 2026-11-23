'use client'

import { MASK_LIMIT } from '@/core/tools/mask/masks'
import { Button } from '@/ui/Button'

import { MaskEditorCard } from './mask-editor-card'
import type { MaskEditorState } from './mask-editor-state'
import { MaskReferenceTiles } from './mask-reference-tiles'
import { RunWith } from './run-with'

interface MaskEditorPanelProps {
  editor: MaskEditorState
}

/**
 * Right column of the editor: the primary card, the region tiles and run controls.
 */
export function MaskEditorPanel(props: MaskEditorPanelProps) {
  const { editor } = props
  const isFull = editor.maskSlots.length >= MASK_LIMIT

  return (
    <aside data-mask-panel className="flex min-h-0 w-90 shrink-0 flex-col gap-3 overflow-y-auto">
      <MaskEditorCard
        src={editor.src}
        label={editor.versionLabel}
        count={editor.maskSlots.length}
        max={MASK_LIMIT}
        canRemove={editor.canDeleteMask}
        onRemove={editor.onDeleteMask}
      />

      <MaskReferenceTiles
        slots={editor.maskSlots}
        activeId={editor.activeMaskId}
        canAdd={editor.canAddMask}
        onAdd={editor.onAddMask}
        onSelect={editor.onSelectMask}
      />

      <div className="flex items-center justify-between gap-2">
        <span data-mask-counter className="text-xxs text-fg-3 tabular-nums">
          {`${String(editor.maskSlots.length)}/${String(MASK_LIMIT)} refs`}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={!editor.canAddMask || isFull}
          onClick={editor.onAddMask}
        >
          Add refs
        </Button>
      </div>

      <div className="mt-auto">
        <RunWith {...editor.runWith} />
      </div>
    </aside>
  )
}
