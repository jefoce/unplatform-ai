'use client'

import { isNil } from 'lodash-es'
import { Focus } from 'lucide-react'

import { BlurFocusRow } from '@/features/tools/blur-focus-row'
import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Slider } from '@/ui/Slider'

interface BlurOptionsChipProps {
  label: string
  strength: number
  focus: number | null
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
}

/**
 * Blur option chip and its Blur and Focus popover.
 */
export function BlurOptionsChip(props: BlurOptionsChipProps) {
  const { label, strength, focus, isOpen } = props

  const handleStrengthChange = (value: number) => {
    // Blur shows the photo only, so a strength drag drops the focus dots.
    useBlurPreviewStore.getState().hideDots()
    props.onStrength(value)
  }

  return (
    <Popover open={isOpen} onOpenChange={props.onOpenChange}>
      <PopoverTrigger asChild>
        <Chip size="bar" aria-label={label}>
          <Focus size={14} aria-hidden />
          {label}
        </Chip>
      </PopoverTrigger>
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
            min={0}
            max={100}
            step={1}
            ariaLabel="Blur"
            onValueChange={handleStrengthChange}
          />
        </div>
        <BlurFocusRow
          focus={focus ?? 50}
          isAuto={isNil(focus)}
          range={{ min: 0, max: 100, step: 1 }}
          onFocusChange={props.onFocus}
          onAuto={props.onAutoFocus}
        />
      </PopoverContent>
    </Popover>
  )
}
