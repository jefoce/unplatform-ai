'use client'

import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'
import { Slider } from '@/ui/Slider'

interface MlxPresetSliderProps {
  label: string
  hint: string

  /** Null keeps the model's standard value. */
  value: number | null
  standard: number
  min: number
  max: number
  step: number
  onChange: (value: number | null) => void
}

export function MlxPresetSlider(props: MlxPresetSliderProps) {
  const { label, hint, value, standard, min, max, step } = props
  const isStandard = isNil(value)
  const shown = value ?? standard

  const handleReset = () => {
    props.onChange(null)
  }

  return (
    <div className="space-y-2">
      <div className="flex h-6 items-center justify-between gap-2">
        <p className="text-xs font-medium text-fg">
          {label}: {shown}
          {isStandard && <span className="text-fg-2"> (standard)</span>}
        </p>
        {!isStandard && (
          <Button size="sm" variant="ghost" onClick={handleReset}>
            Use standard
          </Button>
        )}
      </div>
      <Slider
        ariaLabel={label}
        value={shown}
        min={min}
        max={max}
        step={step}
        onValueChange={props.onChange}
      />
      <p className="text-xxs text-fg-2">{hint}</p>
    </div>
  )
}
