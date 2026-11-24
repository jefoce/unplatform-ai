'use client'

import type { ToolAvailability } from '@/core/edits/tool-availability'
import type { RecordKind } from '@/core/feed/grid-item'
import type { PixelSize } from '@/core/media/geometry'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

import type { RestoreRunKind, SmoothRunKind, ToolsPillPanelProps } from './tools-pill-panel'
import type { UpscaleRunChoice } from './upscale-panel'
import type { BlurPreviewState } from './use-blur-preview'
import type { MattingRunController } from './use-matting-run'
import type { ToolModeState } from './use-tool-mode'
import type { UpscaleRunController } from './use-upscale-run'

export interface PanelRunState {
  isRestoreRunning: boolean
  isBlurRunning: boolean
  isSmoothRunning: boolean
  handleRestoreRun: (kind: RestoreRunKind) => void
  handleBlurRun: () => void
  handleSmoothRun: (mode: SmoothRunKind) => void
  handleRestoreModelDownloaded: () => void
}

export interface ToolPanelPropsParams {
  item: HistoryItem
  kind: RecordKind
  toolMode: ToolModeState
  availability: ToolAvailability
  selectedSource: ToolAvailabilityEntry | null
  matting: MattingRunController
  upscale: UpscaleRunController
  blurPreview: BlurPreviewState
  strength: number
  runs: PanelRunState
  size: PixelSize | null
  durationSec: number | null
  sources: ToolAvailabilityEntry[]
  mattingSources: ToolAvailabilityEntry[]
  onStrengthChange: (strength: number) => void
  onMattingSourceChange: (source: ToolAvailabilityEntry) => void
  onDownloadModel: (modelId: string) => void
  onUpscaleRun: (choice: UpscaleRunChoice) => void
  onMattingRun: () => void
  onEdgeChange: (edge: ToolEdgeMode) => void
}

/**
 * Props object for the tool panel body, assembled once per render.
 */
export function toolPanelProps(params: ToolPanelPropsParams): ToolsPillPanelProps {
  const { item, toolMode, runs, matting, upscale } = params

  const handleCancelUpscale = () => {
    void upscale.cancel()
  }

  const handleCancelMatting = () => {
    void matting.cancel()
  }

  return {
    kind: params.kind,
    item,
    mode: toolMode.mode,
    availability: params.availability,
    upscaleSources: params.sources,
    mattingSources: params.mattingSources,
    source: params.selectedSource,
    edge: matting.edge,
    isUpscaleRunning: upscale.isRunning,
    upscaleProgress: upscale.progress ?? 0,
    isMattingRunning: matting.isRunning,
    mattingProgress: matting.progress ?? 0,
    mattingVersionId: matting.versionId,
    mattingStamp: matting.stamp,
    restoreImageSrc: item.mediaSrc,
    restoreResultSize: params.size,
    isRestoreRunning: runs.isRestoreRunning,
    blurPreview: params.blurPreview,
    isBlurRunning: runs.isBlurRunning,
    smoothFps: null,
    smoothDurationSec: params.durationSec,
    isSmoothRunning: runs.isSmoothRunning,
    onSelectTool: toolMode.onSelectTool,
    onSelectUpscale: params.onUpscaleRun,
    onSelectMattingSource: params.onMattingSourceChange,
    onRunMatting: params.onMattingRun,
    onRunRestore: runs.handleRestoreRun,
    onBlurStrengthChange: params.onStrengthChange,
    onRunBlur: runs.handleBlurRun,
    onRunSmooth: runs.handleSmoothRun,
    onRestoreModelDownloaded: runs.handleRestoreModelDownloaded,
    onCancelUpscale: handleCancelUpscale,
    onCancelMatting: handleCancelMatting,
    onCancelRestore: toolMode.onClose,
    onCancelBlur: toolMode.onClose,
    onCancelSmooth: toolMode.onClose,
    onEdgeChange: params.onEdgeChange,
    onDownloadModel: params.onDownloadModel,
    onClose: toolMode.onClose,
  }
}
