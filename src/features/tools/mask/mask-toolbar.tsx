'use client'

import { Contrast, Trash2 } from 'lucide-react'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelSelect } from '@/features/tools/model-select'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import { MaskBrushControls } from './mask-brush-controls'
import { type MaskEditorMode, type MaskEditTool } from './mask-editor-types'
import { MaskHistoryButtons } from './mask-history-buttons'
import { MaskRefinePopover } from './mask-refine-popover'
import { MaskToolButtons } from './mask-tool-buttons'

interface MaskToolbarProps {
  mode: MaskEditorMode
  tool: MaskEditTool
  radius: number
  hardness: number
  growStep: number
  featherStep: number
  canUndo: boolean
  canRedo: boolean
  segmentSources: ToolAvailabilityEntry[]
  segmentSelectedKey: string | null
  onSelectSegmentModel: (value: string) => void
  onSegmentDownload: (modelId: string) => void
  onToolChange: (tool: MaskEditTool) => void
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
  onInvert: () => void
  onGrow: () => void
  onShrink: () => void
  onFeather: () => void
  onClear: () => void
  onUndo: () => void
  onRedo: () => void
}

/**
 * Mask tools, brush shape controls, refine operations and history.
 */
export function MaskToolbar(props: MaskToolbarProps) {
  const isMaskMode = props.mode === 'mask'

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <div className="flex items-center gap-2 rounded-xl glass-control p-1">
        <MaskToolButtons
          tool={props.tool}
          isMaskMode={isMaskMode}
          onToolChange={props.onToolChange}
        />
        {isMaskMode && props.tool === 'segment' && (
          <ModelSelect
            sources={props.segmentSources}
            selectedKey={props.segmentSelectedKey}
            defaultModelId={defaultModelIdForToolRole('segment')}
            label="Segment model"
            emptyText="No segmenter is available."
            onSelect={props.onSelectSegmentModel}
            onDownload={props.onSegmentDownload}
          />
        )}
      </div>
      <div className="flex items-center gap-3 rounded-xl glass-control px-2 py-1">
        <MaskBrushControls
          radius={props.radius}
          hardness={props.hardness}
          onRadiusChange={props.onRadiusChange}
          onHardnessChange={props.onHardnessChange}
        />
      </div>
      {isMaskMode && (
        <div className="flex items-center gap-1 rounded-xl glass-control p-1">
          <MaskRefinePopover
            growStep={props.growStep}
            featherStep={props.featherStep}
            onGrow={props.onGrow}
            onShrink={props.onShrink}
            onFeather={props.onFeather}
          />
          <Tooltip content="Invert mask">
            <Button size="sm" variant="ghost" aria-label="Invert mask" onClick={props.onInvert}>
              <Contrast size={14} aria-hidden />
            </Button>
          </Tooltip>
          <Tooltip content="Clear mask">
            <Button size="sm" variant="ghost" aria-label="Clear mask" onClick={props.onClear}>
              <Trash2 size={14} aria-hidden />
            </Button>
          </Tooltip>
        </div>
      )}
      {!isMaskMode && (
        <div className="flex items-center gap-1 rounded-xl glass-control p-1">
          <Tooltip content="Clear mask">
            <Button size="sm" variant="ghost" aria-label="Clear mask" onClick={props.onClear}>
              <Trash2 size={14} aria-hidden />
            </Button>
          </Tooltip>
        </div>
      )}
      <div className="flex items-center gap-1 rounded-xl glass-control p-1">
        <MaskHistoryButtons
          canUndo={props.canUndo}
          canRedo={props.canRedo}
          onUndo={props.onUndo}
          onRedo={props.onRedo}
        />
      </div>
    </div>
  )
}
