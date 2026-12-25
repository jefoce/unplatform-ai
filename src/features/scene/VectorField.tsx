'use client'

import type { Vec3 } from '@/core/scene/camera-moves'

import { AxisInput } from './AxisInput'

const AXES = ['X', 'Y', 'Z'] as const

interface VectorFieldProps {
  label: string
  value: Vec3
  min?: number
  step?: number
  onChange: (value: Vec3) => void
}

/** Label and three numbers on one line: X, Y and Z. */
export function VectorField(props: VectorFieldProps) {
  const { label, value, step = 0.1 } = props

  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-xs text-fg-2">{label}</span>
      <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
        {AXES.map((axis, index) => {
          const handleChange = (next: number) => {
            const [x, y, z] = value
            const changed: Vec3 = [x, y, z]

            changed[index as 0 | 1 | 2] = next
            props.onChange(changed)
          }

          return (
            <AxisInput
              key={axis}
              name={`${label} ${axis}`}
              value={value[index as 0 | 1 | 2]}
              min={props.min}
              step={step}
              onChange={handleChange}
            />
          )
        })}
      </div>
    </div>
  )
}
