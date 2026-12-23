'use client'

import { useState } from 'react'

import type { ToolInputs } from '@/core/tools/tool-inputs'
import { FOCUS_SPEC, STRENGTH_SPEC } from '@/core/tools/tool-option-number-specs'
import { numberRangeOf, resolvedNumberValue } from '@/core/tools/tool-option-resolve'
import type { ToolNumberSpec, ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { BlurOptionsChip } from '../generate/BlurOptionsChip'
import { blurLabel } from '../generate/tool-bar-option-chips'

interface VideoToolNumberSettingsProps {
  specs: ToolNumberSpec[]
  inputs: ToolInputs
  source: ToolAvailabilityEntry | null
  onStrengthChange: (name: string, value: ToolOptionValue) => void
  onFocusChange: (value: number) => void
  onAutoFocus: () => void
}

/**
 * Blur and Focus sliders behind the panel blur chip.
 */
export function VideoToolNumberSettings(props: VideoToolNumberSettingsProps) {
  const { specs, inputs, source } = props
  const [isOpen, setIsOpen] = useState(false)

  const strengthSpec =
    specs.find((spec) => {
      return spec.id === STRENGTH_SPEC.id
    }) ?? STRENGTH_SPEC

  const strengthRange = numberRangeOf(strengthSpec, source)
  const focusRange = numberRangeOf(FOCUS_SPEC, source)

  const strength =
    resolvedNumberValue({ spec: strengthSpec, source, inputs }) ??
    strengthRange.defaultValue ??
    STRENGTH_SPEC.defaultValue ??
    0

  const focus = resolvedNumberValue({ spec: FOCUS_SPEC, source, inputs })

  const handleStrength = (value: number): void => {
    props.onStrengthChange(strengthSpec.id, value)
  }

  return (
    <BlurOptionsChip
      variant="panel"
      label={blurLabel(strength, focus ?? undefined)}
      strength={strength}
      focus={focus}
      strengthRange={strengthRange}
      focusRange={focusRange}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      onStrength={handleStrength}
      onFocus={props.onFocusChange}
      onAutoFocus={props.onAutoFocus}
    />
  )
}
