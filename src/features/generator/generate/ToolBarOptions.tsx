'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { isOneOf } from '@/core/guards'
import type { PixelSize } from '@/core/media/geometry'
import { RESTORE_KINDS } from '@/core/tools/restore'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ToolModeInput } from '@/features/image-generator/tool-mode-store'
import { ToolDownloadSection } from '@/features/tools/tool-download-section'
import { pickToolSource } from '@/features/tools/tool-sources'
import { useToolModelDownload } from '@/features/tools/use-tool-model-download'
import { useToolSources } from '@/features/tools/use-tool-sources'

import { withToolInputs } from './tool-bar-body'
import { depthChipHandlers } from './tool-bar-depth-chip'
import {
  type ChipSelectors,
  isModelShown,
  parameterChipFor,
  sourcesForTool,
} from './ToolBarOptionChips'
import { toolModelChip } from './ToolBarOptionParts'

interface ToolBarOptionsProps {
  toolKind: ToolKind
  inputs: ToolInputs | null
  source: ToolAvailabilityEntry | null
  sourceSize: PixelSize | null
  input: ToolModeInput | null
  hasAlpha: boolean
  onInputsChange: (inputs: ToolInputs) => void
  onSourceChange: (source: ToolAvailabilityEntry | null) => void
}

/**
 * Tool parameter chips for the prompt bar, led by the tier picker.
 */
export function ToolBarOptions(props: ToolBarOptionsProps) {
  const { toolKind, inputs, source } = props

  const sources = useToolSources('image')
  const download = useToolModelDownload()
  const list = sourcesForTool(sources, toolKind)

  const handlePatch = (patch: Record<string, unknown>): void => {
    if (isNil(inputs)) {
      return
    }

    props.onInputsChange(withToolInputs(inputs, patch))
  }

  const handleModelSelect = (key: string): void => {
    const picked = pickToolSource({ sources: list, sourceKey: key })

    props.onSourceChange(picked)

    if (!isNil(picked) && isOneOf(RESTORE_KINDS, picked.tier)) {
      handlePatch({ kind: picked.tier })
    }
  }

  const handleDownload = (modelId: string): void => {
    download.openFor([modelId])
  }

  const handleScale = (value: string): void => {
    const scale = value === '4' ? 4 : 2

    handlePatch({ scale })
  }

  const handleRestore = (value: string): void => {
    handlePatch({ kind: value })
  }

  const handleSmooth = (value: string): void => {
    handlePatch({ mode: value })
  }

  const handleEdge = (value: string): void => {
    handlePatch({ edge: value })
  }

  const handleStrength = (value: number): void => {
    handlePatch({ strength: value })
  }

  const handleFocus = (value: number): void => {
    handlePatch({ focus: value })
  }

  const handleAutoFocus = (): void => {
    handlePatch({ focus: undefined })
  }

  let modelChip: ReactNode = null

  if (isModelShown(toolKind, list.length)) {
    modelChip = toolModelChip({
      sources: list,
      selected: source ?? pickToolSource({ sources: list, sourceKey: null }),
      onSelect: handleModelSelect,
      onDownload: handleDownload,
    })
  }

  if (isNil(inputs)) {
    return modelChip
  }

  const selectors: ChipSelectors = {
    onScale: handleScale,
    onRestore: handleRestore,
    onSmooth: handleSmooth,
    onEdge: handleEdge,
    onStrength: handleStrength,
    onFocus: handleFocus,
    onAutoFocus: handleAutoFocus,
    ...depthChipHandlers(handlePatch),
  }

  return (
    <>
      {modelChip}
      {parameterChipFor({
        toolKind,
        inputs,
        selectors,
        sourceSize: props.sourceSize,
        input: props.input,
        hasAlpha: props.hasAlpha,
      })}
      <ToolDownloadSection title="Download tool model?" download={download} />
    </>
  )
}
