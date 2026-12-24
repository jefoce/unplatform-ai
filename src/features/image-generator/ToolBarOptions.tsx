'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import type { PixelSize } from '@/core/media/geometry'
import { restoreDownloadIdsFor } from '@/core/tools/restore'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { isModelShown, sourcesForTool } from '@/features/generator/generate/tool-bar-sources'
import { ToolModelChip } from '@/features/generator/generate/ToolModelChip'
import { useRestoreOptionSources } from '@/features/tools/restore-options'
import { pickToolSource } from '@/features/tools/tool-sources'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'
import { useToolSources } from '@/features/tools/use-tool-sources'

import { parameterChipFor } from './tool-bar-option-chips'
import { ToolExtraOptionChips } from './ToolExtraOptionChips'
import { useToolBarOptionActions } from './use-tool-bar-option-actions'

interface ToolBarOptionsProps {
  toolKind: ToolKind
  inputs: ToolInputs | null
  source: ToolAvailabilityEntry | null
  sourceSize: PixelSize | null
  input: ToolModeInput | null
  hasAlpha: boolean
  download: ToolModelDownload
  onInputsChange: (inputs: ToolInputs) => void
  onSourceChange: (source: ToolAvailabilityEntry | null) => void
}

/**
 * Tool parameter chips for the prompt bar, led by the tier picker.
 */
export function ToolBarOptions(props: ToolBarOptionsProps) {
  const { toolKind, inputs, source, download } = props
  const sources = useToolSources('image')
  const baseList = sourcesForTool(sources, toolKind)

  const list = useRestoreOptionSources({
    sources: baseList,
    media: 'image',
    hasColor: false,
    isEnabled: toolKind === 'restore',
  })

  const actions = useToolBarOptionActions({
    inputs,
    list,
    onInputsChange: props.onInputsChange,
    onSourceChange: props.onSourceChange,
  })

  const handleDownload = (modelId: string): void => {
    if (toolKind === 'restore') {
      download.openFor(restoreDownloadIdsFor(modelId))

      return
    }

    download.openFor([modelId])
  }

  let modelChip: ReactNode = null

  if (isModelShown(toolKind, list.length)) {
    modelChip = (
      <ToolModelChip
        sources={list}
        selected={source ?? pickToolSource({ sources: list, sourceKey: null })}
        onSelect={actions.handleModelSelect}
        onDownload={handleDownload}
      />
    )
  }

  const extraChips = <ToolExtraOptionChips kind={toolKind} source={source} />

  if (isNil(inputs)) {
    return (
      <>
        {modelChip}
        {extraChips}
      </>
    )
  }

  return (
    <>
      {modelChip}
      {parameterChipFor({
        toolKind,
        inputs,
        selectors: actions.selectors,
        source,
        sourceSize: props.sourceSize,
        input: props.input,
        hasAlpha: props.hasAlpha,
        download,
      })}
      {extraChips}
    </>
  )
}
