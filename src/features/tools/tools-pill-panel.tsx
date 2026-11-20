'use client'

import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { MattingPopover } from './matting-popover'
import { ToolsMenu } from './tools-menu'
import { UpscalePanel, type UpscaleRunChoice } from './upscale-panel'

export const TOOLS_MENU = 'menu'
export const TOOLS_UPSCALE = 'upscale'
export const TOOLS_MATTING = 'matting'

export type ToolsMode = typeof TOOLS_MENU | typeof TOOLS_UPSCALE | typeof TOOLS_MATTING

interface ToolsPillPanelProps {
  mode: ToolsMode
  item: ImageGridItem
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
  onRunUpscale: (choice: UpscaleRunChoice) => void
  onRunMatting: () => void
  onEdgeChange: (edge: ToolEdgeMode) => void
  onClose: () => void
}

/**
 * Content switch inside the stage Tools popover.
 */
export function ToolsPillPanel(props: ToolsPillPanelProps) {
  if (props.mode === TOOLS_MENU) {
    return (
      <ToolsMenu
        hasUpscale={props.upscaleSources.length > 0}
        hasMatting={props.mattingSources.length > 0}
        onSelectUpscale={props.onSelectUpscale}
        onSelectMatting={props.onSelectMatting}
        onSelectMask={props.onSelectMask}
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
        onClose={props.onClose}
        onRun={props.onRunUpscale}
      />
    )
  }

  return (
    <MattingPopover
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
      onRun={props.onRunMatting}
      onClose={props.onClose}
    />
  )
}
