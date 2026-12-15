'use client'

import { isOneOf } from '@/core/guards'
import { DEPTH_MAP_DETAILS } from '@/core/tools/depth-map'
import { Switch } from '@/ui/form/Switch'

import { OptionRow } from './option-row'
import { TOOL_PANEL_CLASSES, toolPanelClass, toolRunLabel } from './panel-layout'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolPanelProps } from './panels/types'
import { useDepthPanel } from './panels/use-depth-panel'
import { ToolDownloadSection } from './tool-download-section'
import { toolOptionsKey } from './tool-options-key'
import { ToolPanelFooter } from './tool-panel-footer'
import { ToolSourceRows } from './tool-source-rows'
import { useToolPanelKeyDown } from './use-panel-keydown'

/**
 * Source, detail and invert rows for one Depth map run.
 */
export function DepthPanel(props: ToolPanelProps) {
  const {
    isInvert,
    detail,
    detailChoices,
    setIsInvert,
    setDetail,
    handleRun,
    download,
    sources,
    isSourcesLoading,
    selectedKey,
    priceUsd,
    handleSourceSelect,
    extraOptions,
    optionValues,
    handleOptionChange,
  } = useDepthPanel({
    item: props.item,
    versionId: props.versionId,
  })

  const handleKeyDown = useToolPanelKeyDown(props.onClose, handleRun)

  return (
    <div
      data-depth-panel
      className={toolPanelClass({ layout: props.layout, panel: TOOL_PANEL_CLASSES })}
      onKeyDown={handleKeyDown}
    >
      <ToolSourceRows
        sources={sources}
        isLoading={isSourcesLoading}
        selectedKey={selectedKey}
        onSelect={handleSourceSelect}
      />

      <div role="radiogroup" aria-label="Detail" className="space-y-1">
        {detailChoices.map((option) => {
          const handleSelect = () => {
            if (isOneOf(DEPTH_MAP_DETAILS, option.value)) {
              setDetail(option.value)
            }
          }

          return (
            <OptionRow
              key={option.value}
              selected={detail === option.value}
              title={option.label}
              subtitle={option.detail}
              onSelect={handleSelect}
            />
          )
        })}
      </div>

      <div className="flex items-center justify-between gap-2 px-2">
        <span className="text-xs font-medium text-fg">Invert</span>
        <Switch checked={isInvert} onCheckedChange={setIsInvert} aria-label="Invert depth" />
      </div>

      <PanelToolOptions
        options={extraOptions}
        values={optionValues}
        onChange={handleOptionChange}
      />

      <ToolDownloadSection title="Download Depth map model?" download={download} />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Apply' })}
        isPrimaryDisabled={false}
        priceUsd={priceUsd}
        optionsKey={toolOptionsKey([selectedKey, detail, isInvert, optionValues])}
        onCancel={props.onClose}
        onPrimary={handleRun}
      />
    </div>
  )
}
