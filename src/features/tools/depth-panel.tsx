'use client'

import { DEPTH_MAP_DETAILS, type DepthMapDetail } from '@/core/tools/depth-map'
import { DEPTH_DETAIL_SPEC } from '@/core/tools/tool-option-choice-specs'
import { Switch } from '@/ui/form/Switch'

import { OptionRow } from './option-row'
import { TOOL_PANEL_CLASSES, toolPanelClass, toolRunLabel } from './panel-layout'
import type { ToolPanelProps } from './panels/types'
import { useDepthPanel } from './panels/use-depth-panel'
import { ToolDownloadSection } from './tool-download-section'
import { toolOptionsKey } from './tool-options-key'
import { ToolPanelFooter } from './tool-panel-footer'
import { useToolPanelKeyDown } from './use-panel-keydown'

function detailChoice(detail: DepthMapDetail) {
  return DEPTH_DETAIL_SPEC.choices.find((choice) => {
    return choice.value === detail
  })
}

/**
 * Invert and Detail rows for one Depth map run.
 */
export function DepthPanel(props: ToolPanelProps) {
  const { isInvert, detail, setIsInvert, setDetail, handleRun, download } = useDepthPanel({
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
      <div role="radiogroup" aria-label="Detail" className="space-y-1">
        {DEPTH_MAP_DETAILS.map((option) => {
          const handleSelect = () => {
            setDetail(option)
          }

          const choice = detailChoice(option)

          return (
            <OptionRow
              key={option}
              selected={detail === option}
              title={choice?.label ?? option}
              subtitle={choice?.detail ?? ''}
              onSelect={handleSelect}
            />
          )
        })}
      </div>

      <div className="flex items-center justify-between gap-2 px-2">
        <span className="text-xs font-medium text-fg">Invert</span>
        <Switch checked={isInvert} onCheckedChange={setIsInvert} aria-label="Invert depth" />
      </div>

      <ToolDownloadSection title="Download Depth map model?" download={download} />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Apply' })}
        isPrimaryDisabled={false}
        priceUsd={null}
        optionsKey={toolOptionsKey([isInvert, detail])}
        onCancel={props.onClose}
        onPrimary={handleRun}
      />
    </div>
  )
}
