'use client'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import { ModelSelect } from '@/features/tools/model-select'

import type { MaskEditorState } from './mask-editor-state'

interface MaskEngineRowProps {
  editor: MaskEditorState
}

/**
 * Segment engine picker, shown beside the Segment tool while it is active.
 */
export function MaskEngineRow(props: MaskEngineRowProps) {
  const { editor } = props

  return (
    <div data-mask-engine-row className="flex w-56 max-w-full items-center">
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
