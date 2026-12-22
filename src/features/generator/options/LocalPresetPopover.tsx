'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import type { LocalPresetOption } from '@/core/presets/common/local-options'
import type { LocalRun } from '@/core/schemas/local-run'
import { OptionPopover } from '@/ui/OptionPopover'

import { runOfPreset } from './local-run'

const NO_PRESET = 'none'

interface LocalPresetPopoverProps {
  options: readonly LocalPresetOption[]
  run: LocalRun | null
  onChange: (run: LocalRun | null) => void
  onResolution: (resolution: string) => void
  icon?: ReactNode
  trigger?: ReactNode
}

export function localPresetName(
  options: readonly LocalPresetOption[],
  run: LocalRun | null,
): string {
  const found = options.find((option) => {
    return option.id === run?.preset
  })

  return found?.name ?? 'Preset'
}

/** One click for a saved resolution, settings and LoRA mix. */
export function LocalPresetPopover(props: LocalPresetPopoverProps) {
  const { options, run } = props

  const ids = options.map((option) => {
    return option.id
  })

  const labels = Object.fromEntries(
    options.map((option) => {
      return [option.id, option.name]
    }),
  )

  const handleValueChange = (id: string) => {
    const preset = options.find((option) => {
      return option.id === id
    })

    props.onChange(runOfPreset(preset))

    if (!isNil(preset?.resolution)) {
      props.onResolution(preset.resolution)
    }
  }

  return (
    <OptionPopover
      label="Preset"
      options={[NO_PRESET, ...ids]}
      labels={{ ...labels, [NO_PRESET]: 'No preset' }}
      chipLabels={{ [NO_PRESET]: 'Preset' }}
      value={run?.preset ?? NO_PRESET}
      onValueChange={handleValueChange}
      icon={props.icon}
      trigger={props.trigger}
      contentClassName="max-h-[min(60vh,22rem)] overflow-y-auto"
    />
  )
}
