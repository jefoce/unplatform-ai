'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { EDGE_SPEC } from '@/core/tools/tool-option-choice-specs'
import { resolvedChoices } from '@/core/tools/tool-option-resolve'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/history-item'

import { openMaskEditor } from '../mask/mask-editor-store'
import { pickToolSource } from '../tool-sources'
import { useMattingRun } from '../use-matting-run'
import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRunGate } from '../use-tool-run-gate'
import { useToolSources } from '../use-tool-sources'
import { builtinModelIdsOf, customSourceOf } from './tool-options'
import { useToolOptionValues } from './use-tool-option-values'

interface UseMattingPanelParams {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
}

const EDGE_MODES = ['soft', 'hard'] as const

interface MattingEdgeControl {
  edge: ToolEdgeMode
  setEdge: (edge: ToolEdgeMode) => void
}

interface SelectMattingSourceParams {
  nextSource: ToolAvailabilityEntry
  setSelectedSource: (source: ToolAvailabilityEntry) => void
  edgeControl: MattingEdgeControl
}

function fallbackEdgeOf(source: ToolAvailabilityEntry, edge: ToolEdgeMode): ToolEdgeMode | null {
  const edges = resolvedChoices(EDGE_SPEC, customSourceOf(source))

  const isAllowed = edges.some((choice) => {
    return choice.value === edge
  })

  if (isAllowed) {
    return null
  }

  const fallback = edges[0]?.value

  if (isOneOf(EDGE_MODES, fallback)) {
    return fallback
  }

  return null
}

function selectMattingSource(params: SelectMattingSourceParams): void {
  const { nextSource, setSelectedSource, edgeControl } = params

  setSelectedSource(nextSource)
  const fallback = fallbackEdgeOf(nextSource, edgeControl.edge)

  if (!isNil(fallback)) {
    edgeControl.setEdge(fallback)
  }
}

/**
 * Source, edge, run and result state for one background removal panel.
 */
export function useMattingPanel(params: UseMattingPanelParams) {
  const { item, versionId, onClose } = params
  const { mattingSources, isLoading } = useToolSources(item.recordKind)

  const download = useToolModelDownload({
    owner: { toolKind: 'remove_background', recordId: item.recordId },
  })

  const matting = useMattingRun(download)
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'remove_background_video' : 'remove_background'

  const firstSource = pickToolSource({
    sources: mattingSources,
    sourceKey: null,
    defaultModelId: defaultModelIdForToolRole(role),
  })

  const [selectedSource, setSelectedSource] = useState<ToolAvailabilityEntry | null>(firstSource)
  const source = selectedSource ?? firstSource
  const customSource = customSourceOf(source)
  const optionValues = useToolOptionValues('remove_background', customSource)
  const canRefine = !isVideo && !isNil(matting.versionId)

  const gate = useToolRunGate({
    download,
    modelIds: builtinModelIdsOf(source),
    onRun: () => {
      if (isNil(source)) {
        return
      }

      void matting.run([
        {
          item,
          source,
          edge: matting.edge,
          fromVersionId: versionId,
          toolOptions: optionValues.values,
        },
      ])
    },
  })

  const handleEdgeChange = (edge: ToolEdgeMode) => {
    if (!isNil(matting.versionId)) {
      void matting.applyEdge({ recordId: item.recordId, versionId: matting.versionId, edge })

      return
    }

    matting.setEdge(edge)
  }

  const handleSourceChange = (nextSource: ToolAvailabilityEntry) => {
    selectMattingSource({ nextSource, setSelectedSource, edgeControl: matting })
  }

  const handleRefine = () => {
    if (!canRefine || isNil(matting.versionId)) {
      return
    }

    openMaskEditor(item, matting.versionId)
    onClose()
  }

  const handleCancel = () => {
    void matting.cancel([item.recordId])
    onClose()
  }

  return {
    matting,
    download,
    role,
    sources: mattingSources,
    isSourcesLoading: isLoading,
    source,
    priceUsd: source?.priceUsd ?? null,
    canRefine,
    onSourceChange: handleSourceChange,
    onRun: gate.handleRun,
    onEdgeChange: handleEdgeChange,
    onRefine: handleRefine,
    onCancel: handleCancel,
    onDownload: gate.handleDownload,
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
  }
}
