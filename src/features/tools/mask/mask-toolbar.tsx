'use client'

import { MaskBrushControls } from './mask-brush-controls'
import type { MaskEditTool } from './mask-editor-types'
import { MaskHistoryButtons } from './mask-history-buttons'
import { MaskOperationButtons } from './mask-operation-buttons'
import { MaskToolButtons } from './mask-tool-buttons'

interface MaskToolbarProps {
  tool: MaskEditTool
  radius: number
  hardness: number
  growStep: number
  featherStep: number
  canUndo: boolean
  canRedo: boolean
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
 * Mask tools, brush shape controls, mask operations and history.
 */
export function MaskToolbar(props: MaskToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-page-2/95 p-2">
      <MaskToolButtons tool={props.tool} onToolChange={props.onToolChange} />
      <MaskBrushControls
        radius={props.radius}
        hardness={props.hardness}
        onRadiusChange={props.onRadiusChange}
        onHardnessChange={props.onHardnessChange}
      />
      <MaskOperationButtons
        growStep={props.growStep}
        featherStep={props.featherStep}
        onInvert={props.onInvert}
        onGrow={props.onGrow}
        onShrink={props.onShrink}
        onFeather={props.onFeather}
        onClear={props.onClear}
      />
      <MaskHistoryButtons
        canUndo={props.canUndo}
        canRedo={props.canRedo}
        onUndo={props.onUndo}
        onRedo={props.onRedo}
      />
    </div>
  )
}
