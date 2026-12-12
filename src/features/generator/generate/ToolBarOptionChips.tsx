'use client'

import { isNil } from 'lodash-es'
import { Activity, ImageUp, Scissors, WandSparkles } from 'lucide-react'
import type { ReactNode } from 'react'

import { UPSCALE_SCALES, upscaleTargetsFor } from '@/core/edits/tool-availability'
import type { PixelSize } from '@/core/media/geometry'
import {
  BlurBackgroundToolInputSchema,
  RemoveBackgroundToolInputSchema,
  RestoreToolInputSchema,
  SmoothMotionToolInputSchema,
  type ToolInputs,
  UpscaleToolInputSchema,
} from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ToolModeInput } from '@/features/image-generator/tool-mode-store'
import type { ToolSources } from '@/features/tools/use-tool-sources'
import { OptionPopover } from '@/ui/OptionPopover'

import { BlurBarPreview } from './BlurBarPreview'
import { depthChip } from './tool-bar-depth-chip'
import { UPSCALE_LABELS, UPSCALE_VALUES, upscaleTargetOf } from './upscale-target-states'

export function isModelShown(toolKind: ToolKind, count: number): boolean {
  if (toolKind === 'blur_background') {
    return false
  }

  if (toolKind === 'smooth_motion') {
    return count > 0
  }

  return count > 0
}

const RESTORE_VALUES = ['faces', 'denoise', 'colorize'] as const
const RESTORE_LABELS = { faces: 'Faces', denoise: 'Denoise', colorize: 'Colorize' } as const

const RESTORE_DETAILS = {
  faces: 'Restore and sharpen faces.',
  denoise: 'Remove noise and grain.',
  colorize: 'Add color to a mono image.',
} as const

export const SMOOTH_VALUES = ['2x', '4x', 'slow'] as const
export const SMOOTH_LABELS = { '2x': '2x', '4x': '4x', slow: 'Slow motion' } as const

const SMOOTH_DETAILS = {
  '2x': 'Double the frame rate.',
  '4x': 'Quadruple the frame rate.',
  slow: 'Stretch the clip in time.',
} as const

export const EDGE_VALUES = ['soft', 'hard'] as const
export const EDGE_LABELS = { soft: 'Soft', hard: 'Hard' } as const
const EDGE_DETAILS = { soft: 'Feathered cut edge.', hard: 'Crisp cut edge.' } as const

function restoreDetail(value: (typeof RESTORE_VALUES)[number]): string {
  return RESTORE_DETAILS[value]
}

function smoothDetail(value: (typeof SMOOTH_VALUES)[number]): string {
  return SMOOTH_DETAILS[value]
}

function edgeDetail(value: (typeof EDGE_VALUES)[number]): string {
  return EDGE_DETAILS[value]
}

export function sourcesForTool(sources: ToolSources, toolKind: ToolKind): ToolAvailabilityEntry[] {
  if (toolKind === 'upscale') {
    return sources.upscaleSources
  }

  if (toolKind === 'remove_background') {
    return sources.mattingSources
  }

  if (toolKind === 'restore') {
    return sources.restoreSources
  }

  if (toolKind === 'blur_background') {
    return sources.blurSources
  }

  if (toolKind === 'smooth_motion') {
    return sources.smoothSources
  }

  if (toolKind === 'depth_map') {
    return sources.depthSources
  }

  if (toolKind === 'clean_up') {
    return sources.cleanUpSources
  }

  return []
}

export interface ChipSelectors {
  onScale: (value: string) => void
  onRestore: (value: string) => void
  onSmooth: (value: string) => void
  onEdge: (value: string) => void
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
  onDetail: (value: string) => void
  onDepthInvert: (value: string) => void
}

interface UpscaleChipParams {
  inputs: ToolInputs
  selectors: ChipSelectors
  sourceSize: PixelSize | null
}

function upscaleChip(params: UpscaleChipParams): ReactNode {
  const { inputs, selectors, sourceSize } = params
  const parsed = UpscaleToolInputSchema.safeParse(inputs)
  const scale = parsed.success ? parsed.data.scale : 2
  const value = scale === 4 ? '4' : '2'
  const targets = upscaleTargetsFor({ size: sourceSize, scales: UPSCALE_SCALES, media: 'image' })

  const isOptionDisabled = (option: string): boolean => {
    return upscaleTargetOf(targets, option)?.enabled === false
  }

  const reasonForOption = (option: string): string | null => {
    return upscaleTargetOf(targets, option)?.reason ?? null
  }

  return (
    <OptionPopover
      label="Target"
      options={UPSCALE_VALUES}
      labels={UPSCALE_LABELS}
      value={value}
      onValueChange={selectors.onScale}
      icon={<ImageUp size={14} aria-hidden />}
      optionDisabled={isOptionDisabled}
      optionReason={reasonForOption}
    />
  )
}

function restoreChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = RestoreToolInputSchema.safeParse(inputs)
  const kind = parsed.success ? parsed.data.kind : 'faces'

  return (
    <OptionPopover
      label="Restore"
      options={RESTORE_VALUES}
      labels={RESTORE_LABELS}
      value={kind}
      onValueChange={selectors.onRestore}
      icon={<WandSparkles size={14} aria-hidden />}
      optionDetail={restoreDetail}
    />
  )
}

export function blurLabel(strength: number, focus: number | undefined): string {
  const prefix = `Blur ${String(strength)} \u00b7 Focus`

  if (isNil(focus)) {
    return `${prefix} Auto`
  }

  return `${prefix} ${String(focus)}`
}

interface BlurChipParams {
  inputs: ToolInputs
  selectors: ChipSelectors
  input: ToolModeInput | null
  hasAlpha: boolean
  sourceSize: PixelSize | null
}

function blurChip(params: BlurChipParams): ReactNode {
  const { inputs, selectors, input, hasAlpha, sourceSize } = params
  const parsed = BlurBackgroundToolInputSchema.safeParse(inputs)
  const strength = parsed.success ? parsed.data.strength : 40
  const focus = parsed.success ? parsed.data.focus : undefined
  const label = blurLabel(strength, focus)

  return (
    <BlurBarPreview
      label={label}
      recordId={input?.recordId ?? null}
      versionId={input?.versionId ?? null}
      hasAlpha={hasAlpha}
      sourceSize={sourceSize}
      strength={strength}
      focus={focus ?? null}
      onStrength={selectors.onStrength}
      onFocus={selectors.onFocus}
      onAutoFocus={selectors.onAutoFocus}
    />
  )
}

function smoothChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = SmoothMotionToolInputSchema.safeParse(inputs)
  const mode = parsed.success ? parsed.data.mode : '2x'

  return (
    <OptionPopover
      label="Mode"
      options={SMOOTH_VALUES}
      labels={SMOOTH_LABELS}
      value={mode}
      onValueChange={selectors.onSmooth}
      icon={<Activity size={14} aria-hidden />}
      optionDetail={smoothDetail}
    />
  )
}

function mattingChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = RemoveBackgroundToolInputSchema.safeParse(inputs)
  const edge = parsed.success ? parsed.data.edge : 'soft'

  return (
    <OptionPopover
      label="Edge"
      options={EDGE_VALUES}
      labels={EDGE_LABELS}
      value={edge}
      onValueChange={selectors.onEdge}
      icon={<Scissors size={14} aria-hidden />}
      optionDetail={edgeDetail}
    />
  )
}

interface ParameterChipParams {
  toolKind: ToolKind
  inputs: ToolInputs
  selectors: ChipSelectors
  sourceSize: PixelSize | null
  input: ToolModeInput | null
  hasAlpha: boolean
}

export function parameterChipFor(params: ParameterChipParams): ReactNode {
  const { toolKind, inputs, selectors, sourceSize, input, hasAlpha } = params

  if (toolKind === 'upscale') {
    return upscaleChip({ inputs, selectors, sourceSize })
  }

  if (toolKind === 'restore') {
    return restoreChip(inputs, selectors)
  }

  if (toolKind === 'blur_background') {
    return blurChip({ inputs, selectors, input, hasAlpha, sourceSize })
  }

  if (toolKind === 'smooth_motion') {
    return smoothChip(inputs, selectors)
  }

  if (toolKind === 'remove_background') {
    return mattingChip(inputs, selectors)
  }

  if (toolKind === 'depth_map') {
    return depthChip(inputs, selectors)
  }

  return null
}
