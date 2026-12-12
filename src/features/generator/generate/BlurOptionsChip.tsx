'use client'

import { isNil } from 'lodash-es'
import { Focus } from 'lucide-react'

import { BlurFocusRow } from '@/features/tools/blur-focus-row'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Slider } from '@/ui/Slider'

import type { BlurPreviewVisibility } from './use-blur-preview-visibility'

interface BlurOptionsChipProps {
  label: string
  strength: number
  focus: number | null
  visibility: BlurPreviewVisibility
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
}

/**
 * Blur option chip and its strength and focus popover.
 */
export function BlurOptionsChip(props: BlurOptionsChipProps) {
  const { label, strength, focus, visibility } = props

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip
          size="bar"
          aria-label={label}
          onPointerEnter={visibility.show}
          onPointerLeave={visibility.hideSoon}
          onFocus={visibility.show}
          onBlur={visibility.hideSoon}
        >
          <Focus size={14} aria-hidden />
          {label}
        </Chip>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="z-50 w-64 space-y-3"
        onPointerEnter={visibility.show}
        onPointerLeave={visibility.hideSoon}
        onFocus={visibility.show}
        onBlur={visibility.hideSoon}
      >
        <div className="space-y-1">
          <span className="text-xs font-medium text-fg">Strength</span>
          <Slider
            value={strength}
            min={0}
            max={100}
            step={1}
            ariaLabel="Blur strength"
            onValueChange={props.onStrength}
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
