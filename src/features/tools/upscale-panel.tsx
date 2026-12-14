'use client'

import { type HistoryItem } from '@/lib/feed/output-items'

import { ModelSelect } from './model-select'
import { TOOL_PANEL_CLASSES, toolPanelClass, toolRunLabel } from './panel-layout'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolPanelProps } from './panels/types'
import { useUpscalePanel } from './panels/use-upscale-panel'
import { ToolDownloadSection } from './tool-download-section'
import { ToolPanelFooter } from './tool-panel-footer'
import { UpscaleSummary } from './upscale-summary'
import { UpscaleTargets } from './upscale-targets'
import { useEscapeCancel, useToolPanelKeyDown } from './use-panel-keydown'

interface UpscalePanelProps extends ToolPanelProps {
  items?: readonly HistoryItem[]
  onStarted?: () => void
}

/**
 * Target scale and source picker body in the stage Tools panel.
 */
export function UpscalePanel(props: UpscalePanelProps) {
  const { item, versionId, items } = props

  const {
    sources,
    isSourcesLoading,
    priceUsd,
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
    resultSizes,
    isDisabled,
    isRunning,
    handleSelectScale,
    handleRun,
    handleDownload,
    handleCancel,
  } = useUpscalePanel({
    item,
    versionId,
    items,
    onClose: props.onClose,
    onStarted: props.onStarted,
  })

  useEscapeCancel(handleCancel, isRunning)
  const handleKeyDown = useToolPanelKeyDown(handleCancel, handleRun)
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

      <UpscaleSummary resultSizes={resultSizes} priceUsd={null} />

      <ToolDownloadSection title="Download upscale model?" download={download} />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Upscale' })}
        isPrimaryDisabled={isDisabled}
        priceUsd={priceUsd}
        primaryDataAttr="data-upscale-run"
        optionsKey={optionsKey}
        onCancel={handleCancel}
        onPrimary={handleRun}
      />
    </div>
  )
}
