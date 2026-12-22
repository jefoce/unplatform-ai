'use client'

import type { ToolInputs } from '@/core/tools/tool-inputs'
import { resolvedChoices, resolvedChoiceValue } from '@/core/tools/tool-option-resolve'
import type { ToolChoiceSpec } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { toolChoiceIcon } from '../generate/tool-option-icons'
import { SettingsOptionPopover } from '../options/SettingsOptionPopover'

interface VideoToolChoiceSettingProps {
  spec: ToolChoiceSpec
  inputs: ToolInputs
  source: ToolAvailabilityEntry | null
  onPick: (spec: ToolChoiceSpec, value: string) => void
}

/**
 * One tool choice rendered as a panel icon chip.
 */
export function VideoToolChoiceSetting(props: VideoToolChoiceSettingProps) {
  const { spec, inputs, source } = props
  const choices = resolvedChoices(spec, source)
  const labels: Record<string, string> = {}
  const chipLabels: Record<string, string> = {}

  for (const choice of choices) {
    labels[choice.value] = choice.label
    chipLabels[choice.value] = choice.chipLabel
  }

  const handleValueChange = (value: string): void => {
    props.onPick(spec, value)
  }

  return (
    <SettingsOptionPopover
      label={spec.label}
      options={choices.map((choice) => {
        return choice.value
      })}
      labels={labels}
      chipLabels={chipLabels}
      value={resolvedChoiceValue({ spec, source, inputs })}
      icon={toolChoiceIcon(spec.id)}
      onValueChange={handleValueChange}
    />
  )
}
