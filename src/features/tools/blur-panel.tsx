'use client'

import type { KeyboardEvent } from 'react'

import { FOCUS_SPEC, STRENGTH_SPEC } from '@/core/tools/tool-option-number-specs'
import { Slider } from '@/ui/Slider'

import { BlurFocusRow } from './blur-focus-row'
import { useBlurPreviewStore } from './blur-preview-store'
import { TOOL_PANEL_ROOMY_CLASSES, toolPanelClass, toolRunLabel } from './panel-layout'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolPanelProps } from './panels/types'
import { useBlurPanel } from './panels/use-blur-panel'
import { ToolDownloadSection } from './tool-download-section'
import { ToolPanelFooter } from './tool-panel-footer'
import { handleToolPanelKey } from './tool-panel-keys'
import { ToolSourceRows } from './tool-source-rows'

/**
 * Blur background strength row. The stage paints the preview behind the panel.
 */
export function BlurPanel(props: ToolPanelProps) {
  const {
    strength,
    setStrength,
    range,
    focus,
    isAutoFocus,
    setFocus,
    setAutoFocus,
    preview,
    download,
    handleRun,
    sources,
    isSourcesLoading,
    selectedKey,
    priceUsd,
    handleSourceSelect,
    extraOptions,
    optionValues,
    handleOptionChange,
  } = useBlurPanel(props)

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    handleToolPanelKey({ event, onClose: props.onClose, onPrimary: handleRun })
  }

  const handleStrengthChange = (value: number) => {
    // Blur shows the photo only, so a strength drag drops the focus dots.
    useBlurPreviewStore.getState().hideDots()
    setStrength(value)
  }

  const optionsKey = `${selectedKey ?? ''}|${strength}|${focus}|${isAutoFocus}|${JSON.stringify(optionValues)}`

  return (
    <div
      data-blur-panel
      className={toolPanelClass({ layout: props.layout, panel: TOOL_PANEL_ROOMY_CLASSES })}
      onKeyDown={handleKeyDown}
    >
      <ToolSourceRows
        sources={sources}
        isLoading={isSourcesLoading}
        selectedKey={selectedKey}
        onSelect={handleSourceSelect}
      />

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-fg">{STRENGTH_SPEC.label}</span>
          <span className="text-fg-2 tabular-nums">{strength}</span>
        </div>

        <Slider
          value={strength}
          min={range.min}
          max={range.max}
          step={range.step}
          ariaLabel={STRENGTH_SPEC.label}
          onValueChange={handleStrengthChange}
        />

        <BlurFocusRow
          focus={focus}
          isAuto={isAutoFocus}
          range={{ min: FOCUS_SPEC.min, max: FOCUS_SPEC.max, step: FOCUS_SPEC.step }}
          onFocusChange={setFocus}
          onAuto={setAutoFocus}
        />

        {preview.isRunning && <p className="text-xxs text-fg-3">Rendering preview…</p>}
      </div>

      <PanelToolOptions
        options={extraOptions}
        values={optionValues}
        onChange={handleOptionChange}
      />

      <ToolDownloadSection title="Download Blur background model?" download={download} />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Apply' })}
        isPrimaryDisabled={false}
        priceUsd={priceUsd}
        optionsKey={optionsKey}
        onCancel={props.onClose}
        onPrimary={handleRun}
      />
    </div>
  )
}
