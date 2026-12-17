'use client'

import type { UpscaleTargetState } from '@/core/edits/tool-availability'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { SCALE_SPEC } from '@/core/tools/tool-option-choice-specs'

import { OptionRow } from './option-row'

function choiceOf(scale: number) {
  return SCALE_SPEC.choices.find((choice) => {
    return choice.value === String(scale)
  })
}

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
        const choice = choiceOf(target.scale)
        const detail = choice?.detail ?? `${value} times the source size`
        const subtitle = isDisabled ? target.reason : detail

        const handleSelect = () => {
          props.onSelect(value)
        }

        return (
          <OptionRow
            key={value}
            selected={target.scale === scale}
            disabled={isDisabled}
            disabledReason={target.reason ?? undefined}
            title={choice?.label ?? `${value}x`}
            subtitle={subtitle ?? detail}
            onSelect={handleSelect}
          />
        )
      })}
    </div>
  )
}
