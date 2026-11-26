'use client'

import { ModelDownloadDialog } from './model-download-dialog'
import { ModelSelect } from './model-select'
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
    upscale,
    download,
    role,
    defaultModelId,
    sourceId,
    setSourceId,
    selectedScale,
    scales,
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

  return (
    <div
      role="dialog"
      aria-label="Upscale"
      data-upscale-popover
      className="w-72 space-y-2"
      onKeyDown={handleKeyDown}
    >
      <ModelSelect
        sources={sources}
        selectedKey={sourceId}
        defaultModelId={defaultModelId}
        label="Upscale model"
        emptyText="No upscaler is available."
        onSelect={setSourceId}
        onDownload={handleDownload}
      />

      {isTargetVisible && (
        <>
          <p className="px-2 pt-1 text-xs font-medium text-fg-2">Target</p>
          <UpscaleTargets scales={scales} scale={selectedScale} onSelect={handleSelectScale} />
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

      <ToolPanelFooter
        primaryLabel="Upscale"
        isPrimaryDisabled={isDisabled}
        isPrimaryLoading={isRunning}
        primaryDataAttr="data-upscale-run"
        onCancel={handleCancel}
        onPrimary={handleRun}
      />

      {upscale.isDialogOpen && (
        <ModelDownloadDialog
          role={role}
          modelId={upscale.dialogModelId}
          onOpenChange={upscale.onDialogOpenChange}
          onReady={upscale.onModelReady}
        />
      )}

      <ToolDownloadSection title="Download upscale model?" download={download} />
    </div>
  )
}
