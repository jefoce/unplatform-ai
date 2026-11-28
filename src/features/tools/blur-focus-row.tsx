'use client'

import { Button } from '@/ui/Button'
import { Slider } from '@/ui/Slider'

interface BlurFocusRange {
  min: number
  max: number
  step: number
}

interface BlurFocusRowProps {
  focus: number
  isAuto: boolean
  range: BlurFocusRange
  onFocusChange: (value: number) => void
  onAuto: () => void
}

/**
 * Focus plane row. Auto leaves the server to pick the sharp depth.
 */
export function BlurFocusRow(props: BlurFocusRowProps) {
  const { focus, isAuto, range } = props
  let label = String(focus)

  if (isAuto) {
    label = 'Auto'
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-fg">Focus</span>
        <div className="flex items-center gap-2">
          <span className="text-fg-2 tabular-nums" data-blur-focus-value>
            {label}
          </span>
          <Button size="sm" variant="ghost" data-blur-auto disabled={isAuto} onClick={props.onAuto}>
            Auto
          </Button>
        </div>
      </div>

      <Slider
        value={focus}
        min={range.min}
        max={range.max}
        step={range.step}
        ariaLabel="Focus"
        onValueChange={props.onFocusChange}
      />
    </div>
  )
}
