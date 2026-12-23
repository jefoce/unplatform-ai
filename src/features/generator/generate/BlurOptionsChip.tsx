'use client'

import { isNil } from 'lodash-es'
import { Focus } from 'lucide-react'

import type { ToolNumberRange } from '@/core/tools/tool-option-spec-types'
import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'
import { BlurFocusRow } from '@/features/tools/BlurFocusRow'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Slider } from '@/ui/Slider'

import { SettingIconChip } from '../options/SettingIconChip'
import { blurValueLabel } from './blur-value'

interface BlurOptionsChipProps {
  label: string
  strength: number
  focus: number | null
  strengthRange: ToolNumberRange
  focusRange: ToolNumberRange
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
  variant?: 'bar' | 'panel'
}

/**
 * Blur option chip and its Blur and Focus popover.
 */
export function BlurOptionsChip(props: BlurOptionsChipProps) {
  const { label, strength, focus, isOpen, variant = 'bar' } = props
  const valueLabel = blurValueLabel(strength, focus)

  const handleStrengthChange = (value: number) => {
    // Blur shows the photo only, so a strength drag drops the focus dots.
    useBlurPreviewStore.getState().hideDots()
    props.onStrength(value)
  }

  let triggerNode = (
    <PopoverTrigger asChild>
      <Chip size="bar" aria-label={label}>
        <Focus size={14} aria-hidden />
        {label}
      </Chip>
    </PopoverTrigger>
  )

  if (variant === 'panel') {
    triggerNode = (
      <SettingIconChip
        ariaLabel={`Blur: ${valueLabel}`}
        tooltip={`Blur: ${valueLabel}`}
        icon={<Focus size={14} aria-hidden />}
        label={valueLabel}
      />
    )
  }

  return (
    <Popover open={isOpen} onOpenChange={props.onOpenChange}>
      {triggerNode}
      <PopoverContent align="start" className="z-50 w-64 space-y-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-fg">Blur</span>
            <span className="text-fg-2 tabular-nums" data-blur-strength-value>
              {strength}
            </span>
          </div>
          <Slider
            value={strength}
            min={props.strengthRange.min}
            max={props.strengthRange.max}
            step={props.strengthRange.step}
            ariaLabel="Blur"
            onValueChange={handleStrengthChange}
          />
        </div>
        <BlurFocusRow
          focus={focus ?? props.focusRange.defaultValue ?? 50}
          isAuto={isNil(focus)}
          range={props.focusRange}
          onFocusChange={props.onFocus}
          onAuto={props.onAutoFocus}
        />
      </PopoverContent>
    </Popover>
  )
}
