'use client'

import { Sparkles } from 'lucide-react'

import type { ImageComplexity, ImageOption } from '@/core/presets/image/types'
import { OptionPopover } from '@/ui/OptionPopover'

import { useImageGeneratorStore } from '../store'

const AUTO_COMPLEXITY = 'auto'

type ComplexityChoice = ImageComplexity | typeof AUTO_COMPLEXITY

interface ComplexityChipProps {
  options: readonly ImageOption<ImageComplexity>[]
}

/**
 * Complexity chip. Auto maps to the unset field the request omits.
 */
export function ComplexityChip(props: ComplexityChipProps) {
  const complexity = useImageGeneratorStore((state) => {
    return state.complexity ?? null
  })

  const setComplexity = useImageGeneratorStore((state) => {
    return state.setComplexity
  })

  const choices: ComplexityChoice[] = [
    AUTO_COMPLEXITY,
    ...props.options.map((option) => {
      return option.value
    }),
  ]

  const labels: Partial<Record<ComplexityChoice, string>> = { [AUTO_COMPLEXITY]: 'Auto' }

  for (const option of props.options) {
    labels[option.value] = option.label
  }

  const handleValueChange = (next: ComplexityChoice) => {
    const value = next === AUTO_COMPLEXITY ? null : next

    setComplexity(value)
  }

  return (
    <OptionPopover
      label="Complexity"
      options={choices}
      labels={labels}
      value={complexity ?? AUTO_COMPLEXITY}
      onValueChange={handleValueChange}
      icon={<Sparkles size={14} aria-hidden />}
    />
  )
}
