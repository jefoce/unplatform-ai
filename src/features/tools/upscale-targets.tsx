'use client'

import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { CheckItem } from '@/ui/CheckItem'

const TARGETS = [2, 4] as const

interface UpscaleTargetsProps {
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
      {TARGETS.map((target) => {
        return (
          <CheckItem
            key={target}
            value={String(target)}
            label={`${String(target)}x`}
            detail={`${String(target)} times the source size`}
            isChecked={target === scale}
            onSelect={props.onSelect}
          />
        )
      })}
    </div>
  )
}
