'use client'

import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'

import { OptionRow } from './option-row'

interface UpscaleTargetsProps {
  scales: readonly UpscaleScale[]
  scale: UpscaleScale
  onSelect: (value: string) => void
}

/**
 * Target scale radios for the built-in upscaler.
 */
export function UpscaleTargets(props: UpscaleTargetsProps) {
  const { scale } = props

  return (
    <div role="radiogroup" aria-label="Upscale target" className="space-y-1">
      {props.scales.map((target) => {
        const value = String(target)

        const handleSelect = () => {
          props.onSelect(value)
        }

        return (
          <OptionRow
            key={value}
            selected={target === scale}
            title={`${value}x`}
            subtitle={`${value} times the source size`}
            onSelect={handleSelect}
          />
        )
      })}
    </div>
  )
}
