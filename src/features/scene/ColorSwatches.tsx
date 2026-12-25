'use client'

import { OBJECT_COLORS, type ObjectColor } from '@/core/scene/scene-object'
import { cn } from '@/lib/cn'

const COLORS = Object.entries(OBJECT_COLORS) as [ObjectColor, string][]

interface ColorSwatchesProps {
  value: ObjectColor
  onChange: (color: ObjectColor) => void
}

/** Clay colors, so a prompt can say "the red car". */
export function ColorSwatches(props: ColorSwatchesProps) {
  return (
    <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
      {COLORS.map(([color, hex]) => {
        const isActive = color === props.value

        const handlePick = () => {
          props.onChange(color)
        }

        return (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={color}
            onClick={handlePick}
            style={{ backgroundColor: hex }}
            className={cn(
              'size-7 rounded-full border-2 border-transparent transition hover:scale-110 focus-visible:scale-110',
              isActive && 'border-accent',
            )}
          />
        )
      })}
    </div>
  )
}
