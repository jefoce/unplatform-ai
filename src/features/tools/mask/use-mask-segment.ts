'use client'

import type { MaskColor } from '@/core/tools/mask/masks'
import type { ToolBox, ToolPoint } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { useMaskPrompt } from './use-mask-prompt'
import type { MaskEditorTarget } from './use-mask-target'
import { useSegmentModels } from './use-segment-models'
import { useSegmentRun } from './use-segment-run'

interface UseMaskSegmentParams {
  target: MaskEditorTarget | null
  width: number
  height: number
  activeId: MaskColor | null
  onMask: (mask: Uint8Array) => void
}

export interface MaskSegmentState {
  isSegmenting: boolean
  isDialogOpen: boolean
  dialogModelId: string | null
  sources: ToolAvailabilityEntry[]
  selectedKey: string | null
  selectedSource: ToolAvailabilityEntry | null
  onSelectModel: (value: string) => void
  onDownload: (modelId: string) => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
  onPoint: (point: ToolPoint) => void
  onBox: (box: ToolBox) => void
}

/**
 * Runs click segmentation against the selected built-in tier.
 */
export function useMaskSegment(params: UseMaskSegmentParams): MaskSegmentState {
  const { target, width, height, activeId, onMask } = params
  const models = useSegmentModels()
  const run = useSegmentRun({ target, width, height, onMask, selected: models.selected })
  const prompt = useMaskPrompt({ target, activeId, execute: run.execute })

  return {
    isSegmenting: run.isSegmenting,
    isDialogOpen: run.isDialogOpen,
    dialogModelId: run.dialogModelId,
    sources: models.sources,
    selectedKey: models.selectedKey,
    selectedSource: models.selected,
    onSelectModel: models.onSelect,
    onDownload: run.onDownload,
    onDialogOpenChange: run.onDialogOpenChange,
    onModelReady: run.onModelReady,
    onPoint: prompt.onPoint,
    onBox: prompt.onBox,
  }
}
