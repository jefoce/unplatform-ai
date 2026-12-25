'use client'

import { isNil } from 'lodash-es'

import { SliderRow } from '@/ui/SliderRow'

import { useEditorStore } from '../editor-store'
import { PointButton, type PointState } from './PointButton'
import { PointSpace } from './PointSpace'

interface ValueSliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number

  /** Value a double click brings back. */
  resetTo: number
  format: (value: number) => string

  /** Points of this value. Without it the value holds for the whole clip. */
  point?: PointState
  onChange: (value: number) => void
}

/** The slider of the Grade tool, with a point button when the value can change over time. */
export function ValueSlider(props: ValueSliderProps) {
  const { label, value, min, max, step = 1, resetTo, format, point } = props

  const commit = useEditorStore((state) => {
    return state.commit
  })

  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">
        <SliderRow
          label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          defaultValue={resetTo}
          format={format}
          onChange={props.onChange}
          onCommit={commit}
        />
      </div>
      {isNil(point) && <PointSpace />}
      {!isNil(point) && <PointButton label={label} {...point} />}
    </div>
  )
}
