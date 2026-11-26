'use client'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import { ModelSelect } from '@/features/tools/model-select'
import { cn } from '@/lib/cn'

import type { MaskEditorState } from './mask-editor-state'

interface MaskEngineRowProps {
  editor: MaskEditorState
}

/**
 * Segment engine picker in its own row, always shown in mask mode.
 * Inert until Segment is picked so the toolbar never resizes with the tool.
 */
export function MaskEngineRow(props: MaskEngineRowProps) {
  const { editor } = props
  const isDisabled = editor.tool !== 'segment'

  return (
    <div
      data-mask-engine-row
      aria-disabled={isDisabled}
      inert={isDisabled}
      className={cn('flex w-72 max-w-full items-center px-1', isDisabled && 'opacity-50')}
    >
      <ModelSelect
        sources={editor.segmentSources}
        selectedKey={editor.segmentSelectedKey}
        defaultModelId={defaultModelIdForToolRole('segment')}
        label="Segment model"
        emptyText="No segmenter is available."
        size="md"
        onSelect={editor.onSelectSegmentModel}
        onDownload={editor.onSegmentDownload}
      />
    </div>
  )
}
