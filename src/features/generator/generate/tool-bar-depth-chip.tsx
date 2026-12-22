'use client'

import type { ReactNode } from 'react'

import type { ToolInputs } from '@/core/tools/tool-inputs'
import { DEPTH_DETAIL_SPEC, DEPTH_INVERT_SPEC } from '@/core/tools/tool-option-choice-specs'
import { resolvedChoices, resolvedChoiceValue } from '@/core/tools/tool-option-resolve'
import type { ToolChoiceSpec } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { OptionPopover } from '@/ui/OptionPopover'

import { toolChoiceIcon } from './tool-option-icons'

export interface DepthChipHandlers {
  onDetail: (value: string) => void
  onDepthInvert: (value: string) => void
}

/**
 * Bar handlers for the two depth inputs, patched through the shared body.
 */
export function depthChipHandlers(
  patch: (value: Record<string, unknown>) => void,
): DepthChipHandlers {
  const onDetail = (value: string): void => {
    patch(DEPTH_DETAIL_SPEC.inputPatch(value))
  }

  const onDepthInvert = (value: string): void => {
    patch(DEPTH_INVERT_SPEC.inputPatch(value))
  }

  return { onDetail, onDepthInvert }
}

interface DepthChipSelectors {
  onDetail: (value: string) => void
  onDepthInvert: (value: string) => void
}

interface DepthChipParams {
  inputs: ToolInputs
  selectors: DepthChipSelectors
  source: ToolAvailabilityEntry | null
}

interface DepthPopoverParams {
  spec: ToolChoiceSpec
  inputs: ToolInputs
  source: ToolAvailabilityEntry | null
  onValueChange: (value: string) => void
  icon: ReactNode
}

function depthPopover(params: DepthPopoverParams): ReactNode {
  const { spec, inputs, source, onValueChange, icon } = params
  const choices = resolvedChoices(spec, source)
  const details: Record<string, string> = {}

  for (const choice of choices) {
    details[choice.value] = choice.detail
  }

  const labels: Record<string, string> = {}
  const chipLabels: Record<string, string> = {}

  for (const choice of choices) {
    labels[choice.value] = choice.label
    chipLabels[choice.value] = choice.chipLabel
  }

  const optionDetail = (option: string): string | null => {
    return details[option] ?? null
  }

  return (
    <OptionPopover
      label={spec.label}
      options={choices.map((choice) => {
        return choice.value
      })}
      labels={labels}
      chipLabels={chipLabels}
      value={resolvedChoiceValue({ spec, source, inputs })}
      onValueChange={onValueChange}
      icon={icon}
      optionDetail={optionDetail}
    />
  )
}

export function depthChip(params: DepthChipParams): ReactNode {
  const { inputs, selectors, source } = params

  return (
    <>
      {depthPopover({
        spec: DEPTH_DETAIL_SPEC,
        inputs,
        source,
        onValueChange: selectors.onDetail,
        icon: toolChoiceIcon(DEPTH_DETAIL_SPEC.id),
      })}
      {depthPopover({
        spec: DEPTH_INVERT_SPEC,
        inputs,
        source,
        onValueChange: selectors.onDepthInvert,
        icon: toolChoiceIcon(DEPTH_INVERT_SPEC.id),
      })}
    </>
  )
}
