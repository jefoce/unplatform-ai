'use client'

import { ModelSelect } from './model-select'
import { TOOL_PANEL_CLASSES, toolPanelClass, toolRunLabel } from './panel-layout'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolPanelProps } from './panels/types'
import { useUpscalePanel } from './panels/use-upscale-panel'
import { ToolDownloadSection } from './tool-download-section'
import { ToolPanelFooter } from './tool-panel-footer'
import { UpscaleSummary } from './upscale-summary'
import { UpscaleTargets } from './upscale-targets'
import { useToolPanelKeyDown } from './use-panel-keydown'

/**
 * Target scale and source picker body in the stage Tools panel.
 */
export function UpscalePanel(props: ToolPanelProps) {
  const { item, versionId } = props

  const {
    sources,
    isSourcesLoading,
    upscale,
    download,
    defaultModelId,
    sourceId,
    setSourceId,
    selectedScale,
    targets,
    isTargetVisible,
    extraOptions,
    optionValues,
    handleOptionChange,
    resultSize,
    isRunning,
    isDisabled,
    handleSelectScale,
    handleRun,
    handleDownload,
    handleCancel,
  } = useUpscalePanel({ item, versionId, onClose: props.onClose })

  const handleKeyDown = useToolPanelKeyDown(props.onClose, handleRun)
  const optionsKey = `${sourceId ?? ''}|${selectedScale}|${JSON.stringify(optionValues)}`

  return (
    <div
      role="dialog"
      aria-label="Upscale"
      data-upscale-popover
      className={toolPanelClass({ layout: props.layout, panel: TOOL_PANEL_CLASSES })}
      onKeyDown={handleKeyDown}
    >
      <ModelSelect
        sources={sources}
        selectedKey={sourceId}
        defaultModelId={defaultModelId}
        label="Upscale model"
        emptyText="No upscaler is available."
        isLoading={isSourcesLoading}
        onSelect={setSourceId}
        onDownload={handleDownload}
      />

      {isTargetVisible && (
        <>
          <p className="px-2 pt-1 text-xs font-medium text-fg-2">Target</p>
          <UpscaleTargets targets={targets} scale={selectedScale} onSelect={handleSelectScale} />
        </>
      )}

      <PanelToolOptions
        options={extraOptions}
        values={optionValues}
        onChange={handleOptionChange}
      />

      <UpscaleSummary
        resultSize={resultSize}
        priceUsd={null}
        isRunning={isRunning}
        progress={upscale.progress}
      />

      <ToolDownloadSection title="Download upscale model?" download={download} />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Upscale' })}
        isPrimaryDisabled={isDisabled}
        isPrimaryLoading={isRunning}
        primaryDataAttr="data-upscale-run"
        optionsKey={optionsKey}
        onCancel={handleCancel}
        onPrimary={handleRun}
      />
    </div>
  )
}
