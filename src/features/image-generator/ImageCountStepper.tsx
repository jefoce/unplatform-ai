'use client'

import { Minus, Plus } from 'lucide-react'

import { IMAGE_COUNT_MAX } from '@/core/constants'
import { cn } from '@/lib/cn'
import { BAR_CONTROL_CLASSES } from '@/ui/Chip'

interface ImageCountStepperProps {
  count: number
  onChange: (count: number) => void
}

const STEP_BUTTON_CLASSES =
  'flex size-7 shrink-0 items-center justify-center rounded-[calc(var(--radius-control)-2px)] text-fg-2 transition hover:bg-hover-strong hover:text-fg active:bg-hover-strong disabled:pointer-events-none disabled:opacity-40'

/** `- 1/4 +` count chip, capped by IMAGE_COUNT_MAX. */
export function ImageCountStepper(props: ImageCountStepperProps) {
  const { count } = props

  const handleDecrease = (): void => {
    props.onChange(count - 1)
  }

  const handleIncrease = (): void => {
    props.onChange(count + 1)
  }

  const decreaseTitle = count <= 1 ? 'At least 1 image' : undefined

  const increaseTitle =
    count >= IMAGE_COUNT_MAX ? `At most ${String(IMAGE_COUNT_MAX)} images` : undefined

  return (
    <div
      data-demo-image-count={count}
      className={cn('flex shrink-0 items-center gap-0 p-0.5', BAR_CONTROL_CLASSES)}
    >
      <button
        type="button"
        aria-label="Decrease image count"
        title={decreaseTitle}
        disabled={count <= 1}
        onClick={handleDecrease}
        className={STEP_BUTTON_CLASSES}
      >
        <Minus size={12} aria-hidden />
      </button>
      <span aria-live="polite" className="w-8 text-center whitespace-nowrap tabular-nums">
        <span className="font-semibold text-fg">{count}</span>
        <span className="text-fg-2">/{IMAGE_COUNT_MAX}</span>
      </span>
      <button
        type="button"
        aria-label="Increase image count"
        title={increaseTitle}
        disabled={count >= IMAGE_COUNT_MAX}
        onClick={handleIncrease}
        className={STEP_BUTTON_CLASSES}
      >
        <Plus size={12} aria-hidden />
      </button>
    </div>
  )
}
