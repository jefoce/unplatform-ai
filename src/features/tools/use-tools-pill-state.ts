'use client'

import { useMemo, useState } from 'react'

import type { RecordKind } from '@/core/feed/grid-item'
import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem, recordCoverVersion } from '@/lib/feed/output-items'

import { toolAvailabilityOf } from './tool-availability-view'
import { pickToolSource } from './tool-sources'
import type { ToolsPillPanelProps } from './tools-pill-panel'
import { useBlurPreview } from './use-blur-preview'
import { useEditAvailabilityStack } from './use-edit-availability-stack'
import { type MattingRunController, useMattingRun } from './use-matting-run'
import { durationOf, sizeOf, useToolHandlers } from './use-tool-handlers'
import { useToolMode } from './use-tool-mode'
import { toolPanelProps } from './use-tool-panel-props'
import { useToolRuns } from './use-tool-runs'
import { useToolSources } from './use-tool-sources'
import { type UpscaleRunController, useUpscaleRun } from './use-upscale-run'

const BLUR_DEFAULT_STRENGTH = 40

interface UseToolsPillStateParams {
  item: HistoryItem
  kind: RecordKind
}

export interface ToolsPillState {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  panelProps: ToolsPillPanelProps
  upscale: UpscaleRunController
  matting: MattingRunController
}

/**
 * State behind the stage Tools pill: sources, runs, panel props.
 */
export function useToolsPillState(params: UseToolsPillStateParams): ToolsPillState {
  const { item, kind } = params
  const isVideo = isVideoItem(item)
  const [strength, setStrength] = useState(BLUR_DEFAULT_STRENGTH)

  // The first render consumes the request so a later reopen has no target.
  const toolsRun = useMemo(() => {
    return useHistoryVersionStore.getState().takeToolsRun(item.recordId)
  }, [item.recordId])

  const targetVersionId = toolsRun?.versionId ?? recordCoverVersion(item)
  const upscale = useUpscaleRun()
  const matting = useMattingRun()
  const runs = useToolRuns({ recordId: item.recordId, versionId: targetVersionId, strength })

  const { upscaleSources, mattingSources } = useToolSources(kind)
  const mattingRole = isVideo ? 'remove_background_video' : 'remove_background'

  const firstMatting = pickToolSource({
    sources: mattingSources,
    sourceKey: null,
    defaultModelId: defaultModelIdForToolRole(mattingRole),
  })

  const [mattingSource, setMattingSource] = useState<ToolAvailabilityEntry | null>(firstMatting)
  const toolMode = useToolMode({ item, onReset: matting.reset })
  const stack = useEditAvailabilityStack({ recordId: item.recordId, isOpen: toolMode.isOpen })

  const availability = useMemo(() => {
    return toolAvailabilityOf({ stack, versionId: targetVersionId, isVideo })
  }, [stack, targetVersionId, isVideo])

  const selectedSource = mattingSource ?? firstMatting

  const blurPreview = useBlurPreview({
    recordId: item.recordId,
    versionId: targetVersionId,
    strength,
    isOpen: toolMode.isOpen && toolMode.mode === 'blur_background',
  })

  const handlers = useToolHandlers({
    item,
    targetVersionId,
    mode: toolMode.mode,
    upscale,
    matting,
    selectedSource,
  })

  const panelProps = toolPanelProps({
    item,
    kind,
    toolMode,
    availability,
    selectedSource,
    matting,
    upscale,
    blurPreview,
    strength,
    runs,
    size: sizeOf(item),
    durationSec: durationOf(item),
    sources: upscaleSources,
    mattingSources,
    onStrengthChange: setStrength,
    onMattingSourceChange: setMattingSource,
    onDownloadModel: handlers.handleDownloadModel,
    onUpscaleRun: handlers.handleUpscaleRun,
    onMattingRun: handlers.handleMattingRun,
    onEdgeChange: handlers.handleEdgeChange,
  })

  return {
    isOpen: toolMode.isOpen,
    onOpenChange: toolMode.onOpenChange,
    panelProps,
    upscale,
    matting,
  }
}
