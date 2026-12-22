'use client'

import { isEmpty, isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { UPSCALE_SCALES, upscaleTargetsFor } from '@/core/edits/tool-availability'
import type { PixelSize } from '@/core/media/geometry'
import { isRecordSource } from '@/core/schemas/tool-record'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { EDGE_SPEC, SCALE_SPEC, SMOOTH_MODE_SPEC } from '@/core/tools/tool-option-choice-specs'
import { FOCUS_SPEC, STRENGTH_SPEC } from '@/core/tools/tool-option-number-specs'
import {
  numberRangeOf,
  resolvedChoices,
  resolvedChoiceValue,
  resolvedNumberValue,
} from '@/core/tools/tool-option-resolve'
import type { ResolvedToolChoice } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'
import { OptionPopover } from '@/ui/OptionPopover'

import { blurValueLabel } from './blur-value'
import { BlurBarPreview } from './BlurBarPreview'
import { depthChip } from './tool-bar-depth-chip'
import { toolChoiceIcon } from './tool-option-icons'
import { upscaleTargetOf } from './upscale-target-states'

export interface ChipSelectors {
  onScale: (value: string) => void
  onSmooth: (value: string) => void
  onEdge: (value: string) => void
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
  onDetail: (value: string) => void
  onDepthInvert: (value: string) => void
}

interface ChoiceChipParams {
  label: string
  choices: ResolvedToolChoice[]
  value: string
  onValueChange: (value: string) => void
  icon: ReactNode
  optionDisabled?: (option: string) => boolean
  optionReason?: (option: string) => string | null
}

function labelsOf(choices: ResolvedToolChoice[]): Record<string, string> {
  const labels: Record<string, string> = {}

  for (const choice of choices) {
    labels[choice.value] = choice.label
  }

  return labels
}

function chipLabelsOf(choices: ResolvedToolChoice[]): Record<string, string> {
  const labels: Record<string, string> = {}

  for (const choice of choices) {
    labels[choice.value] = choice.chipLabel
  }

  return labels
}

function detailsOf(choices: ResolvedToolChoice[]): Record<string, string> {
  const details: Record<string, string> = {}

  for (const choice of choices) {
    details[choice.value] = choice.detail
  }

  return details
}

function choiceChip(params: ChoiceChipParams): ReactNode {
  const { label, choices, value, onValueChange, icon } = params
  const details = detailsOf(choices)

  const optionDetail = (option: string): string | null => {
    return details[option] ?? null
  }

  return (
    <OptionPopover
      label={label}
      options={choices.map((choice) => {
        return choice.value
      })}
      labels={labelsOf(choices)}
      chipLabels={chipLabelsOf(choices)}
      value={value}
      onValueChange={onValueChange}
      icon={icon}
      optionDisabled={params.optionDisabled}
      optionReason={params.optionReason}
      optionDetail={optionDetail}
    />
  )
}

interface ToolChipParams {
  inputs: ToolInputs
  selectors: ChipSelectors
  source: ToolAvailabilityEntry | null
}

interface UpscaleChipParams extends ToolChipParams {
  sourceSize: PixelSize | null
}

function upscaleChip(params: UpscaleChipParams): ReactNode {
  const { inputs, selectors, source, sourceSize } = params
  const choices = resolvedChoices(SCALE_SPEC, source)
  const value = resolvedChoiceValue({ spec: SCALE_SPEC, source, inputs })
  const scales: UpscaleScale[] = []

  for (const choice of choices) {
    if (choice.value === '2') {
      scales.push(2)
    }

    if (choice.value === '4') {
      scales.push(4)
    }
  }

  const isScaleListEmpty = isEmpty(scales)
  const scaleList = isScaleListEmpty ? UPSCALE_SCALES : scales
  const targets = upscaleTargetsFor({ size: sourceSize, scales: scaleList, media: 'image' })

  const isOptionDisabled = (option: string): boolean => {
    return upscaleTargetOf(targets, option)?.enabled === false
  }

  const reasonForOption = (option: string): string | null => {
    return upscaleTargetOf(targets, option)?.reason ?? null
  }

  return choiceChip({
    label: SCALE_SPEC.label,
    choices,
    value,
    onValueChange: selectors.onScale,
    icon: toolChoiceIcon(SCALE_SPEC.id),
    optionDisabled: isOptionDisabled,
    optionReason: reasonForOption,
  })
}

export function blurLabel(strength: number, focus: number | undefined): string {
  return `Blur ${blurValueLabel(strength, focus)}`
}

interface BlurChipParams {
  inputs: ToolInputs
  selectors: ChipSelectors
  source: ToolAvailabilityEntry | null
  input: ToolModeInput | null
  hasAlpha: boolean
  download: ToolModelDownload
}

function uploadIdOf(input: ToolModeInput | null): string | null {
  if (isNil(input) || isRecordSource(input.source)) {
    return null
  }

  return input.source.uploadId
}

function blurChip(params: BlurChipParams): ReactNode {
  const { inputs, selectors, source, input, hasAlpha, download } = params

  const strength =
    resolvedNumberValue({ spec: STRENGTH_SPEC, source, inputs }) ?? STRENGTH_SPEC.defaultValue ?? 0

  const focus = resolvedNumberValue({ spec: FOCUS_SPEC, source, inputs })
  const label = blurLabel(strength, focus ?? undefined)

  return (
    <BlurBarPreview
      label={label}
      source={{
        recordId: input?.recordId ?? null,
        uploadId: uploadIdOf(input),
        versionId: input?.versionId ?? null,
      }}
      hasAlpha={hasAlpha}
      strength={strength}
      focus={focus}
      strengthRange={numberRangeOf(STRENGTH_SPEC, source)}
      focusRange={numberRangeOf(FOCUS_SPEC, source)}
      download={download}
      onStrength={selectors.onStrength}
      onFocus={selectors.onFocus}
      onAutoFocus={selectors.onAutoFocus}
    />
  )
}

function smoothChip(params: ToolChipParams): ReactNode {
  const { inputs, selectors, source } = params
  const choices = resolvedChoices(SMOOTH_MODE_SPEC, source)
  const value = resolvedChoiceValue({ spec: SMOOTH_MODE_SPEC, source, inputs })

  return choiceChip({
    label: SMOOTH_MODE_SPEC.label,
    choices,
    value,
    onValueChange: selectors.onSmooth,
    icon: toolChoiceIcon(SMOOTH_MODE_SPEC.id),
  })
}

function mattingChip(params: ToolChipParams): ReactNode {
  const { inputs, selectors, source } = params
  const choices = resolvedChoices(EDGE_SPEC, source)
  const value = resolvedChoiceValue({ spec: EDGE_SPEC, source, inputs })

  return choiceChip({
    label: EDGE_SPEC.label,
    choices,
    value,
    onValueChange: selectors.onEdge,
    icon: toolChoiceIcon(EDGE_SPEC.id),
  })
}

interface ParameterChipParams {
  toolKind: ToolKind
  inputs: ToolInputs
  selectors: ChipSelectors
  source: ToolAvailabilityEntry | null
  sourceSize: PixelSize | null
  input: ToolModeInput | null
  hasAlpha: boolean
  download: ToolModelDownload
}

export function parameterChipFor(params: ParameterChipParams): ReactNode {
  const { toolKind, inputs, selectors, source, sourceSize, input, hasAlpha, download } = params

  if (toolKind === 'upscale') {
    return upscaleChip({ inputs, selectors, source, sourceSize })
  }

  if (toolKind === 'blur_background') {
    return blurChip({ inputs, selectors, source, input, hasAlpha, download })
  }

  if (toolKind === 'smooth_motion') {
    return smoothChip({ inputs, selectors, source })
  }

  if (toolKind === 'remove_background') {
    return mattingChip({ inputs, selectors, source })
  }

  if (toolKind === 'depth_map') {
    return depthChip({ inputs, selectors, source })
  }

  return null
}
