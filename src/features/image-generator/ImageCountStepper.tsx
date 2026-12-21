'use client'

import { isNil } from 'lodash-es'
import { Minus, Plus } from 'lucide-react'

import { cn } from '@/lib/cn'
import { BAR_CONTROL_CLASSES } from '@/ui/Chip'
import { Tooltip } from '@/ui/Tooltip'

import { useImageGeneratorStore } from './store'

interface ImageCountStepperProps {
  count: number
  max: number
  onChange: (count: number) => void
}

const STEP_BUTTON_CLASSES =
  'flex size-7 shrink-0 items-center justify-center rounded-control-inner text-fg-2 transition hover:bg-hover-strong hover:text-fg active:bg-hover-strong disabled:pointer-events-none disabled:opacity-40'

/**
 * `- 1/N +` count chip, capped by `max`. Hidden when the model allows one
 * image or a mask is staged.
 */
export function ImageCountStepper(props: ImageCountStepperProps) {
  const { count, max } = props

  const maskPrimaryImageId = useImageGeneratorStore((state) => {
    return state.maskPrimaryImageId
  })

  if (max <= 1 || !isNil(maskPrimaryImageId)) {
    return null
  }

  const handleDecrease = (): void => {
    props.onChange(count - 1)
  }

  const handleIncrease = (): void => {
    props.onChange(count + 1)
  }

  const decreaseTitle = count <= 1 ? 'At least 1 image' : undefined

  const increaseTitle = count >= max ? `At most ${String(max)} images` : undefined

  return (
    <Tooltip content={`Count: ${count}`}>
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
          <span className="text-fg-2">/{max}</span>
        </span>
        <button
          type="button"
          aria-label="Increase image count"
          title={increaseTitle}
          disabled={count >= max}
          onClick={handleIncrease}
          className={STEP_BUTTON_CLASSES}
        >
          <Plus size={12} aria-hidden />
        </button>
      </div>
    </Tooltip>
  )
}
