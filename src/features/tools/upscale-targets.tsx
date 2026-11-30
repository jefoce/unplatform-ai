'use client'

import type { UpscaleTargetState } from '@/core/edits/tool-availability'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'

import { OptionRow } from './option-row'

interface UpscaleTargetsProps {
  targets: readonly UpscaleTargetState[]
  scale: UpscaleScale
  onSelect: (value: string) => void
}

/**
 * Target scale radios for the built-in upscaler.
 * A target over the output cap stays listed so its reason is visible.
 */
export function UpscaleTargets(props: UpscaleTargetsProps) {
  const { scale } = props

  return (
    <div role="radiogroup" aria-label="Upscale target" className="space-y-1">
      {props.targets.map((target) => {
        const value = String(target.scale)
        const isDisabled = !target.enabled
        const subtitle = isDisabled ? target.reason : `${value} times the source size`

        const handleSelect = () => {
          props.onSelect(value)
        }

        return (
          <OptionRow
            key={value}
            selected={target.scale === scale}
            disabled={isDisabled}
            disabledReason={target.reason ?? undefined}
            title={`${value}x`}
            subtitle={subtitle ?? `${value} times the source size`}
            onSelect={handleSelect}
          />
        )
      })}
    </div>
  )
}
