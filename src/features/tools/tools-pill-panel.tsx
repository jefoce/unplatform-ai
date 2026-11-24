'use client'

import type { RecordKind } from '@/core/feed/grid-item'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

import { MattingPopover } from './matting-popover'
import { ToolsMenu } from './tools-menu'
import { UpscalePanel, type UpscaleRunChoice } from './upscale-panel'

export const TOOLS_MENU = 'menu'
export const TOOLS_UPSCALE = 'upscale'
export const TOOLS_MATTING = 'matting'

export type ToolsMode = typeof TOOLS_MENU | typeof TOOLS_UPSCALE | typeof TOOLS_MATTING

interface ToolsPillPanelProps {
  mode: ToolsMode
  kind: RecordKind
  item: HistoryItem
  upscaleSources: ToolAvailabilityEntry[]
  mattingSources: ToolAvailabilityEntry[]
  selectedSource: ToolAvailabilityEntry | null
  isUpscaleRunning: boolean
  upscaleProgress: number | null
  isMattingRunning: boolean
  mattingProgress: number | null
  mattingVersionId: string | null
  mattingEdge: ToolEdgeMode
  mattingStamp: number
  onSelectUpscale: () => void
  onSelectMatting: () => void
  onSelectMattingSource: (source: ToolAvailabilityEntry) => void
  onSelectMask: () => void
  onSelectCleanUp: () => void
  onRunUpscale: (choice: UpscaleRunChoice) => void
  onRunMatting: () => void
  onCancelUpscale: () => void
  onCancelMatting: () => void
  onEdgeChange: (edge: ToolEdgeMode) => void
  onDownloadModel: (modelId: string) => void
  onClose: () => void
}

/**
 * Content switch inside the stage Tools popover.
 */
export function ToolsPillPanel(props: ToolsPillPanelProps) {
  if (props.mode === TOOLS_MENU) {
    return (
      <ToolsMenu
        kind={props.kind}
        hasUpscale={props.upscaleSources.length > 0}
        hasMatting={props.mattingSources.length > 0}
        onSelectUpscale={props.onSelectUpscale}
        onSelectMatting={props.onSelectMatting}
        onSelectMask={props.onSelectMask}
        onSelectCleanUp={props.onSelectCleanUp}
      />
    )
  }

  if (props.mode === TOOLS_UPSCALE) {
    return (
      <UpscalePanel
        item={props.item}
        sources={props.upscaleSources}
        isRunning={props.isUpscaleRunning}
        progress={props.upscaleProgress}
        onCancel={props.onCancelUpscale}
        onClose={props.onClose}
        onRun={props.onRunUpscale}
        onDownload={props.onDownloadModel}
      />
    )
  }

  return (
    <MattingPopover
      kind={props.kind}
      item={props.item}
      sources={props.mattingSources}
      source={props.selectedSource}
      edge={props.mattingEdge}
      onSourceChange={props.onSelectMattingSource}
      isRunning={props.isMattingRunning}
      progress={props.mattingProgress}
      versionId={props.mattingVersionId}
      stamp={props.mattingStamp}
      onEdgeChange={props.onEdgeChange}
      onDownload={props.onDownloadModel}
      onRun={props.onRunMatting}
      onCancel={props.onCancelMatting}
      onClose={props.onClose}
    />
  )
}
