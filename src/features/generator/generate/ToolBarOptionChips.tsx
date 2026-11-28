'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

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
import { BlurFocusRow } from '@/features/tools/blur-focus-row'
import { UpscaleTargets } from '@/features/tools/upscale-targets'
import type { ToolSources } from '@/features/tools/use-tool-sources'
import { Slider } from '@/ui/Slider'

import { chipPopover, choiceRows, type ToolChoice } from './ToolBarOptionParts'

const RESTORE_CHOICES = [
  { value: 'faces', title: 'Faces', subtitle: 'Restore and sharpen faces.' },
  { value: 'denoise', title: 'Denoise', subtitle: 'Remove noise and grain.' },
  { value: 'colorize', title: 'Colorize', subtitle: 'Add color to a mono image.' },
] as const satisfies readonly ToolChoice[]

const SMOOTH_CHOICES = [
  { value: '2x', title: '2x', subtitle: 'Double the frame rate.' },
  { value: '4x', title: '4x', subtitle: 'Quadruple the frame rate.' },
  { value: 'slow', title: 'Slow motion', subtitle: 'Stretch the clip in time.' },
] as const satisfies readonly ToolChoice[]

const EDGE_CHOICES = [
  { value: 'soft', title: 'Soft', subtitle: 'Feathered cut edge.' },
  { value: 'hard', title: 'Hard', subtitle: 'Crisp cut edge.' },
] as const satisfies readonly ToolChoice[]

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

  return []
}

function choiceTitle(choices: readonly ToolChoice[], value: string): string {
  const choice = choices.find((candidate) => {
    return candidate.value === value
  })

  return choice?.title ?? value
}

export interface ChipSelectors {
  onScale: (value: string) => void
  onRestore: (value: string) => void
  onSmooth: (value: string) => void
  onEdge: (value: string) => void
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
}

function upscaleChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = UpscaleToolInputSchema.safeParse(inputs)
  const scale = parsed.success ? parsed.data.scale : 2

  return chipPopover({
    label: `Target ${String(scale)}x`,
    children: <UpscaleTargets scales={[2, 4]} scale={scale} onSelect={selectors.onScale} />,
  })
}

function restoreChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = RestoreToolInputSchema.safeParse(inputs)
  const kind = parsed.success ? parsed.data.kind : 'faces'

  return chipPopover({
    label: choiceTitle(RESTORE_CHOICES, kind),
    children: choiceRows({
      label: 'Restore',
      choices: RESTORE_CHOICES,
      value: kind,
      onSelect: selectors.onRestore,
    }),
  })
}

function blurChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = BlurBackgroundToolInputSchema.safeParse(inputs)
  const strength = parsed.success ? parsed.data.strength : 40
  const focus = parsed.success ? parsed.data.focus : undefined
  const isAuto = isNil(focus)
  const label = isAuto ? 'Blur' : 'Blur + focus'

  return chipPopover({
    label,
    children: (
      <div className="space-y-3">
        <div className="space-y-1">
          <span className="text-xs font-medium text-fg">Strength</span>
          <Slider
            value={strength}
            min={0}
            max={100}
            step={1}
            ariaLabel="Blur strength"
            onValueChange={selectors.onStrength}
          />
        </div>
        <BlurFocusRow
          focus={focus ?? 50}
          isAuto={isAuto}
          range={{ min: 0, max: 100, step: 1 }}
          onFocusChange={selectors.onFocus}
          onAuto={selectors.onAutoFocus}
        />
      </div>
    ),
  })
}

function smoothChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = SmoothMotionToolInputSchema.safeParse(inputs)
  const mode = parsed.success ? parsed.data.mode : '2x'

  return chipPopover({
    label: choiceTitle(SMOOTH_CHOICES, mode),
    children: choiceRows({
      label: 'Smooth mode',
      choices: SMOOTH_CHOICES,
      value: mode,
      onSelect: selectors.onSmooth,
    }),
  })
}

function mattingChip(inputs: ToolInputs, selectors: ChipSelectors): ReactNode {
  const parsed = RemoveBackgroundToolInputSchema.safeParse(inputs)
  const edge = parsed.success ? parsed.data.edge : 'soft'

  return chipPopover({
    label: choiceTitle(EDGE_CHOICES, edge),
    children: choiceRows({
      label: 'Remove background edge',
      choices: EDGE_CHOICES,
      value: edge,
      onSelect: selectors.onEdge,
    }),
  })
}

interface ParameterChipParams {
  toolKind: ToolKind
  inputs: ToolInputs
  selectors: ChipSelectors
}

export function parameterChipFor(params: ParameterChipParams): ReactNode {
  const { toolKind, inputs, selectors } = params

  if (toolKind === 'upscale') {
    return upscaleChip(inputs, selectors)
  }

  if (toolKind === 'restore') {
    return restoreChip(inputs, selectors)
  }

  if (toolKind === 'blur_background') {
    return blurChip(inputs, selectors)
  }

  if (toolKind === 'smooth_motion') {
    return smoothChip(inputs, selectors)
  }

  if (toolKind === 'remove_background') {
    return mattingChip(inputs, selectors)
  }

  return null
}
