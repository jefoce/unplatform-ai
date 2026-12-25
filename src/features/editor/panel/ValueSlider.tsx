'use client'

import { isNil } from 'lodash-es'

import { Slider } from '@/ui/Slider'

import { useEditorStore } from '../editor-store'
import { PointButton, type PointState } from './PointButton'

interface ValueSliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number

  /** Value a double click on the label brings back. */
  resetTo: number
  format: (value: number) => string

  /** Points of this value. Without it the value holds for the whole clip. */
  point?: PointState
  onChange: (value: number) => void
}

/** Label, slider and value on one line. One drag is one undo step. */
export function ValueSlider(props: ValueSliderProps) {
  const { label, value, min, max, step = 1, resetTo, format, point } = props

  const commit = useEditorStore((state) => {
    return state.commit
  })

  const handleReset = () => {
    props.onChange(resetTo)
    commit()
  }

  return (
    <div className="flex h-7 items-center gap-2">
      <button
        type="button"
        title="Double-click to reset"
        onDoubleClick={handleReset}
        className="w-20 shrink-0 truncate text-left text-xs text-fg-3"
      >
        {label}
      </button>
      <Slider
        size="sm"
        ariaLabel={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onValueChange={props.onChange}
        onValueCommit={commit}
      />
      <span className="w-11 shrink-0 text-right text-xs text-fg-2 tabular-nums">
        {format(value)}
      </span>
      {!isNil(point) && <PointButton label={label} {...point} />}
    </div>
  )
}
