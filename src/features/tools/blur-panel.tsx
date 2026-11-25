'use client'

import { Slider } from '@/ui/Slider'

import type { ToolPanelProps } from './panels/types'
import { useBlurPanel } from './panels/use-blur-panel'
import { ToolPanelFooter } from './tool-panel-footer'

/**
 * Blur background strength row. The stage paints the preview behind the panel.
 */
export function BlurPanel(props: ToolPanelProps) {
  const { item, versionId } = props

  const { strength, setStrength, preview, isRunning, handleRun } = useBlurPanel({
    item,
    versionId,
  })

  return (
    <div data-blur-panel className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-fg">Blur</span>
          <span className="text-fg-2 tabular-nums">{strength}</span>
        </div>

        <Slider
          value={strength}
          min={0}
          max={100}
          step={1}
          ariaLabel="Blur"
          onValueChange={setStrength}
        />

        {preview.isRunning && <p className="text-xxs text-fg-3">Rendering preview…</p>}
      </div>

      <ToolPanelFooter
        primaryLabel="Apply"
        isPrimaryDisabled={isRunning}
        onCancel={props.onClose}
        onPrimary={handleRun}
      />
    </div>
  )
}
