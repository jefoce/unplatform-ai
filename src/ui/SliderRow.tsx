'use client'

import { clamp, isNil } from 'lodash-es'
import { Slider as SliderPrimitive } from 'radix-ui'
import type { KeyboardEvent } from 'react'

import { cn } from '@/lib/cn'
import { useBoolean } from '@/lib/use-boolean'

import { SliderRowValue } from './SliderRowValue'

interface SliderRowProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  defaultValue?: number
  isDisabled?: boolean
  format?: (value: number) => string
  onChange: (value: number) => void

  /** Ends one change: the pointer or key is up, or a value was typed or reset. */
  onCommit?: () => void
}

const FAST_STEPS = 10

/** Steps for an arrow key with Shift, 0 for every other key. */
function fastSteps(event: KeyboardEvent<HTMLElement>): number {
  if (!event.shiftKey) {
    return 0
  }

  const isUp = event.key === 'ArrowRight' || event.key === 'ArrowUp'
  const isDown = event.key === 'ArrowLeft' || event.key === 'ArrowDown'

  return (Number(isUp) - Number(isDown)) * FAST_STEPS
}

/**
 * Full-height slider with its label and value inside.
 * Double click resets it, a click on the value types one, Shift with an arrow moves ten steps.
 */
export function SliderRow(props: SliderRowProps) {
  const { label, value, min, max, step, defaultValue = 0, isDisabled = false } = props
  const editing = useBoolean(false)
  const isBipolar = min < 0 && max > 0
  const zeroPercent = ((0 - min) / (max - min)) * 100
  const text = props.format?.(value) ?? String(value)

  const handleValueChange = ([next]: number[]): void => {
    if (!isNil(next)) {
      props.onChange(next)
    }
  }

  const handleReset = (): void => {
    if (!isDisabled) {
      props.onChange(defaultValue)
      props.onCommit?.()
    }
  }

  const handleTyped = (typed: number): void => {
    editing.off()
    props.onChange(clamp(typed, min, max))
    props.onCommit?.()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const steps = fastSteps(event)

    if (steps === 0) {
      return
    }

    event.preventDefault()
    props.onChange(clamp(Number((value + steps * step).toFixed(2)), min, max))
    props.onCommit?.()
  }

  return (
    <div
      data-slider-row={label}
      className={cn('relative h-9 shrink-0', isDisabled && 'opacity-40')}
    >
      <SliderPrimitive.Root
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={isDisabled}
        onValueChange={handleValueChange}
        onValueCommit={props.onCommit}
        onDoubleClick={handleReset}
        onKeyDownCapture={handleKeyDown}
        className="group/slider relative flex size-full touch-none items-center"
      >
        <SliderPrimitive.Track className="relative size-full cursor-pointer overflow-hidden rounded-control glass-control">
          <SliderPrimitive.Range className="absolute h-full bg-hover-strong" />
          {isBipolar && (
            <span
              aria-hidden
              className="absolute top-1/2 h-1.5 w-px -translate-y-1/2 bg-track"
              style={{ left: `${String(zeroPercent)}%` }}
            />
          )}
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={label}
          aria-valuetext={text}
          className="block h-5 w-0.5 rounded-full bg-fg-2 outline-none group-hover/slider:bg-fg focus-visible:bg-accent"
        />
      </SliderPrimitive.Root>
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-fg-2">
        {label}
      </span>
      <SliderRowValue
        label={label}
        value={value}
        text={text}
        isEditing={editing.value}
        isDisabled={isDisabled}
        onEdit={editing.on}
        onCancel={editing.off}
        onSubmit={handleTyped}
      />
    </div>
  )
}
