'use client'

import { isNil } from 'lodash-es'
import { Slider as SliderPrimitive } from 'radix-ui'

import { cn } from '@/lib/cn'

import { CONTROL_HEIGHT_CLASSES, type ControlSize } from './control-size'

type SliderTone = 'default' | 'glass'

interface SliderProps {
  value: number
  onValueChange: (value: number) => void
  onValueCommit?: (value: number) => void
  min: number
  max: number
  step?: number
  className?: string
  ariaLabel?: string
  name?: string
  tone?: SliderTone
  size?: ControlSize
}

const TRACK_CLASSES = {
  default: 'bg-hover shadow-pill',
  glass: 'bg-fg/20',
} satisfies Record<SliderTone, string>

const RANGE_CLASSES = {
  default: 'bg-hover-strong',
  glass: 'bg-fg/70',
} satisfies Record<SliderTone, string>

const THUMB_CLASSES = {
  default: 'bg-white',
  glass: 'bg-fg',
} satisfies Record<SliderTone, string>

/**
 * Single-value ranged slider with a neutral or glass track.
 */
export function Slider(props: SliderProps) {
  const {
    value,
    min,
    max,
    step = 1,
    className,
    ariaLabel,
    name,
    tone = 'default',
    size = 'md',
  } = props

  const handleValueChange = ([nextValue]: number[]) => {
    if (isNil(nextValue)) {
      return
    }

    props.onValueChange(nextValue)
  }

  const handleValueCommit = ([nextValue]: number[]) => {
    if (isNil(nextValue)) {
      return
    }

    props.onValueCommit?.(nextValue)
  }

  return (
    <SliderPrimitive.Root
      value={[value]}
      onValueChange={handleValueChange}
      onValueCommit={handleValueCommit}
      min={min}
      max={max}
      step={step}
      name={name}
      className={cn(
        'relative flex w-full touch-none items-center select-none',
        CONTROL_HEIGHT_CLASSES[size],
        className,
      )}
    >
      <SliderPrimitive.Track
        className={cn(
          'relative h-1 w-full grow cursor-pointer overflow-hidden rounded-full',
          TRACK_CLASSES[tone],
        )}
      >
        <SliderPrimitive.Range
          className={cn('absolute h-full rounded-full', RANGE_CLASSES[tone])}
        />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={ariaLabel}
        className={cn(
          'block size-3 cursor-grab rounded-full transition outline-none focus-visible:bg-accent active:cursor-grabbing',
          THUMB_CLASSES[tone],
        )}
      />
    </SliderPrimitive.Root>
  )
}
