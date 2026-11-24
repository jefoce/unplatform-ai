'use client'

import type { ReactNode } from 'react'

import type { ToolAvailability, ToolKind } from '@/core/edits/tool-availability'
import type { RecordKind } from '@/core/feed/grid-item'
import type { PixelSize } from '@/core/media/geometry'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

import { BlurPanel } from './blur-panel'
import { MattingPopover } from './matting-popover'
import { RestorePanel } from './restore-panel'
import { SmoothPanel } from './smooth-panel'
import { ToolsMenu } from './tools-menu'
import { UpscalePanel, type UpscaleRunChoice } from './upscale-panel'
import type { BlurPreviewState } from './use-blur-preview'

export const TOOLS_MENU = 'menu'
export const TOOLS_UPSCALE = 'upscale'
export const TOOLS_MATTING = 'remove_background'

export type ToolsMode = typeof TOOLS_MENU | ToolKind

export type RestoreRunKind = 'faces' | 'denoise' | 'colorize'

export type SmoothRunKind = '2x' | '4x' | 'slow'

export interface ToolsPillPanelProps {
  kind: RecordKind
  item: HistoryItem
  mode: ToolsMode
  availability: ToolAvailability
  upscaleSources: ToolAvailabilityEntry[]
  mattingSources: ToolAvailabilityEntry[]
  source: ToolAvailabilityEntry | null
  edge: ToolEdgeMode
  isUpscaleRunning: boolean
  upscaleProgress: number | null
  isMattingRunning: boolean
  mattingProgress: number | null
  mattingVersionId: string | null
  mattingStamp: number
  restoreImageSrc: string
  restoreResultSize: PixelSize | null
  isRestoreRunning: boolean
  blurPreview: BlurPreviewState
  isBlurRunning: boolean
  smoothFps: number | null
  smoothDurationSec: number | null
  isSmoothRunning: boolean
  onSelectTool: (tool: ToolKind) => void
  onSelectUpscale: (choice: UpscaleRunChoice) => void
  onSelectMattingSource: (source: ToolAvailabilityEntry) => void
  onRunMatting: () => void
  onRunRestore: (kind: RestoreRunKind) => void
  onBlurStrengthChange: (strength: number) => void
  onRunBlur: () => void
  onRunSmooth: (mode: SmoothRunKind) => void
  onRestoreModelDownloaded: () => void
  onCancelUpscale: () => void
  onCancelMatting: () => void
  onCancelRestore: () => void
  onCancelBlur: () => void
  onCancelSmooth: () => void
  onEdgeChange: (edge: ToolEdgeMode) => void
  onDownloadModel: (modelId: string) => void
  onClose: () => void
}

interface PanelBodyParams {
  props: ToolsPillPanelProps
}

function menuBody(props: ToolsPillPanelProps): ReactNode {
  return (
    <ToolsMenu
      isVideo={props.kind === 'video'}
      availability={props.availability}
      onSelect={props.onSelectTool}
    />
  )
}

function upscaleBody(props: ToolsPillPanelProps): ReactNode {
  return (
    <UpscalePanel
      item={props.item}
      sources={props.upscaleSources}
      isRunning={props.isUpscaleRunning}
      progress={props.upscaleProgress}
      onRun={props.onSelectUpscale}
      onCancel={props.onCancelUpscale}
      onClose={props.onClose}
      onDownload={props.onDownloadModel}
    />
  )
}

function mattingBody(props: ToolsPillPanelProps): ReactNode {
  return (
    <MattingPopover
      kind={props.kind}
      item={props.item}
      sources={props.mattingSources}
      source={props.source}
      edge={props.edge}
      isRunning={props.isMattingRunning}
      progress={props.mattingProgress}
      versionId={props.mattingVersionId}
      stamp={props.mattingStamp}
      onSourceChange={props.onSelectMattingSource}
      onEdgeChange={props.onEdgeChange}
      onDownload={props.onDownloadModel}
      onRun={props.onRunMatting}
      onCancel={props.onCancelMatting}
      onClose={props.onClose}
    />
  )
}

function restoreBody(props: ToolsPillPanelProps): ReactNode {
  return (
    <RestorePanel
      imageSrc={props.restoreImageSrc}
      resultSize={props.restoreResultSize}
      isRunning={props.isRestoreRunning}
      onRun={props.onRunRestore}
      onCancel={props.onCancelRestore}
      onClose={props.onClose}
      onModelDownloaded={props.onRestoreModelDownloaded}
    />
  )
}

function blurBody(props: ToolsPillPanelProps): ReactNode {
  return (
    <BlurPanel
      preview={props.blurPreview}
      isRunning={props.isBlurRunning}
      onStrengthChange={props.onBlurStrengthChange}
      onRun={props.onRunBlur}
      onClose={props.onClose}
    />
  )
}

function smoothBody(props: ToolsPillPanelProps): ReactNode {
  return (
    <SmoothPanel
      sourceFps={props.smoothFps}
      durationSec={props.smoothDurationSec}
      isRunning={props.isSmoothRunning}
      onRun={props.onRunSmooth}
      onClose={props.onClose}
    />
  )
}

function panelBody(params: PanelBodyParams): ReactNode {
  const { props } = params
  const { mode } = props

  if (mode === TOOLS_MENU) {
    return menuBody(props)
  }

  if (mode === 'upscale') {
    return upscaleBody(props)
  }

  if (mode === 'remove_background') {
    return mattingBody(props)
  }

  if (mode === 'restore') {
    return restoreBody(props)
  }

  if (mode === 'blur_background') {
    return blurBody(props)
  }

  return smoothBody(props)
}

/**
 * Body of the stage Tools popover, one panel per tool.
 */
export function ToolsPillPanel(props: ToolsPillPanelProps) {
  return panelBody({ props })
}
