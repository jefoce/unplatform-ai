'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import {
  DEPTH_MAP_DETAILS,
  DEPTH_MODEL_ID,
  type DepthMapDetail,
  type DepthMapToolInputs,
} from '@/core/tools/depth-map'
import { DEPTH_DETAIL_SPEC } from '@/core/tools/tool-option-choice-specs'
import { resolvedChoices } from '@/core/tools/tool-option-resolve'
import type { ResolvedToolChoice } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

import {
  pickToolSource,
  sortToolSources,
  toolSourceKey,
  toolSourceKeyOrNull,
} from '../tool-sources'
import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRuns } from '../use-tool-runs'
import { useToolSources } from '../use-tool-sources'
import { customSourceOf } from './tool-options'
import { useToolOptionValues } from './use-tool-option-values'

interface UseDepthPanelParams {
  item: HistoryItem
  versionId: string | null
}

function detailFromChoices(choices: ResolvedToolChoice[], detail: DepthMapDetail): DepthMapDetail {
  const allowed = choices.flatMap((choice) => {
    if (!isOneOf(DEPTH_MAP_DETAILS, choice.value)) {
      return []
    }

    return [choice.value]
  })

  if (allowed.includes(detail)) {
    return detail
  }

  return allowed[0] ?? detail
}

/**
 * Invert, detail, source and model gate for one Depth map run.
 */
export function useDepthPanel(params: UseDepthPanelParams) {
  const { item, versionId } = params
  const runs = useToolRuns({ item, versionId })
  const download = useToolModelDownload()
  const { depthSources, isLoading } = useToolSources(item.recordKind)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [isInvert, setIsInvert] = useState(false)
  const [detail, setDetail] = useState<DepthMapDetail>('standard')

  const sources = sortToolSources(depthSources)

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: DEPTH_MODEL_ID,
  })

  const customSource = customSourceOf(selected)
  const optionValues = useToolOptionValues('depth_map', customSource)
  const detailChoices = resolvedChoices(DEPTH_DETAIL_SPEC, customSource)
  const selectedDetail = detailFromChoices(detailChoices, detail)

  const handleSourceSelect = (source: ToolAvailabilityEntry) => {
    setSelectedKey(toolSourceKey(source))
  }

  const handleRun = () => {
    const inputs: DepthMapToolInputs = { invert: isInvert, detail: selectedDetail }
    const modelIds: string[] = []

    if (isNil(customSource)) {
      modelIds.push(selected?.modelId ?? DEPTH_MODEL_ID)
    }

    download.check({
      modelIds,
      onReady: () => {
        void runs.runDepth(inputs, { source: customSource, toolOptions: optionValues.values })
      },
    })
  }

  return {
    isInvert,
    detail: selectedDetail,
    detailChoices,
    setIsInvert,
    setDetail,
    handleRun,
    download,
    sources,
    isSourcesLoading: isLoading,
    selectedKey: toolSourceKeyOrNull(selected),
    priceUsd: selected?.priceUsd ?? null,
    handleSourceSelect,
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
  }
}
