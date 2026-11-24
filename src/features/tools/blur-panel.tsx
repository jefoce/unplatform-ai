'use client'

import { useState } from 'react'

import { Slider } from '@/ui/Slider'

import { ToolPanelFooter } from './tool-panel-footer'
import { type BlurPreviewState } from './use-blur-preview'

const BLUR_DEFAULT_STRENGTH = 40

interface BlurPanelProps {
  preview: BlurPreviewState
  isRunning: boolean
  onStrengthChange: (strength: number) => void
  onRun: () => void
  onClose: () => void
}

/**
 * Blur background strength row. The stage paints the preview behind the panel.
 */
export function BlurPanel(props: BlurPanelProps) {
  const { preview, isRunning } = props
  const [strength, setStrength] = useState(BLUR_DEFAULT_STRENGTH)

  const handleStrengthChange = (next: number) => {
    setStrength(next)
    props.onStrengthChange(next)
  }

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
          onValueChange={handleStrengthChange}
        />

        {preview.isRunning && <p className="text-xxs text-fg-3">Rendering preview…</p>}
      </div>

      <ToolPanelFooter
        primaryLabel="Apply"
        isPrimaryDisabled={isRunning}
        onCancel={props.onClose}
        onPrimary={props.onRun}
      />
    </div>
  )
}
