'use client'

import { Button } from '@/ui/Button'
import { Slider } from '@/ui/Slider'

import { useBlurPreviewStore } from './blur-preview-store'

interface BlurFocusRange {
  min: number
  max: number
  step: number
}

function hideFocusBand(): void {
  useBlurPreviewStore.getState().setBandVisible(false)
}

function releaseFocusDots(): void {
  useBlurPreviewStore.getState().hideDots()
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

  const dotsFocus = isAuto ? null : focus

  const handleFocusChange = (value: number) => {
    useBlurPreviewStore.getState().setBandVisible(true)
    useBlurPreviewStore.getState().showDots(value)
    props.onFocusChange(value)
  }

  const handleFocusCommit = () => {
    hideFocusBand()
    releaseFocusDots()
  }

  const handleFocusEnter = () => {
    useBlurPreviewStore.getState().showDots(dotsFocus)
  }

  const handleAuto = () => {
    hideFocusBand()
    releaseFocusDots()
    props.onAuto()
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-fg">Focus</span>
        <div className="flex items-center gap-2">
          <span className="text-fg-2 tabular-nums" data-blur-focus-value>
            {label}
          </span>
          {!isAuto && (
            <Button size="sm" variant="ghost" data-blur-auto onClick={handleAuto}>
              Auto
            </Button>
          )}
        </div>
      </div>

      <div onPointerEnter={handleFocusEnter} onPointerLeave={releaseFocusDots}>
        <Slider
          value={focus}
          min={range.min}
          max={range.max}
          step={range.step}
          ariaLabel="Focus"
          onValueChange={handleFocusChange}
          onValueCommit={handleFocusCommit}
        />
      </div>
    </div>
  )
}
