'use client'

import { Contrast, Trash2 } from 'lucide-react'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import { ModelSelect } from '@/features/tools/model-select'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import { MaskBrushControls } from './mask-brush-controls'
import { MASK_CONTROL_CLASSES, MASK_GROUP_CLASSES } from './mask-control'
import type { MaskEditorState } from './mask-editor-state'
import { MaskHistoryButtons } from './mask-history-buttons'
import { MaskRefinePopover } from './mask-refine-popover'
import { MaskToolButtons } from './mask-tool-buttons'

interface MaskToolbarProps {
  editor: MaskEditorState
}

/**
 * Mask tools, brush shape controls, refine operations and history.
 */
export function MaskToolbar(props: MaskToolbarProps) {
  const { editor } = props
  const isMaskMode = editor.mode === 'mask'

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <div data-mask-group className={cn(MASK_GROUP_CLASSES, 'gap-2')}>
        <MaskToolButtons editor={editor} />
        {isMaskMode && editor.tool === 'segment' && (
          <ModelSelect
            sources={editor.segmentSources}
            selectedKey={editor.segmentSelectedKey}
            defaultModelId={defaultModelIdForToolRole('segment')}
            label="Segment model"
            emptyText="No segmenter is available."
            onSelect={editor.onSelectSegmentModel}
            onDownload={editor.onSegmentDownload}
          />
        )}
      </div>
      <div data-mask-group className={cn(MASK_GROUP_CLASSES, 'gap-3 px-2')}>
        <MaskBrushControls editor={editor} />
      </div>
      {isMaskMode && (
        <div data-mask-group className={cn(MASK_GROUP_CLASSES, 'gap-1')}>
          <MaskRefinePopover
            growStep={editor.growStep}
            featherStep={editor.featherStep}
            onGrow={editor.onGrow}
            onShrink={editor.onShrink}
            onFeather={editor.onFeather}
          />
          <Tooltip content="Invert mask">
            <Button
              size="sm"
              variant="ghost"
              className={MASK_CONTROL_CLASSES}
              aria-label="Invert mask"
              onClick={editor.onInvert}
            >
              <Contrast size={14} aria-hidden />
            </Button>
          </Tooltip>
          <Tooltip content="Clear mask">
            <Button
              size="sm"
              variant="ghost"
              className={MASK_CONTROL_CLASSES}
              aria-label="Clear mask"
              onClick={editor.onClear}
            >
              <Trash2 size={14} aria-hidden />
            </Button>
          </Tooltip>
        </div>
      )}
      {!isMaskMode && (
        <div data-mask-group className={cn(MASK_GROUP_CLASSES, 'gap-1')}>
          <Tooltip content="Clear mask">
            <Button
              size="sm"
              variant="ghost"
              className={MASK_CONTROL_CLASSES}
              aria-label="Clear mask"
              onClick={editor.onClear}
            >
              <Trash2 size={14} aria-hidden />
            </Button>
          </Tooltip>
        </div>
      )}
      <div data-mask-group className={cn(MASK_GROUP_CLASSES, 'gap-1')}>
        <MaskHistoryButtons editor={editor} />
      </div>
    </div>
  )
}
