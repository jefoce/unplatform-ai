'use client'

import { isNil } from 'lodash-es'

import type { ToolInputs } from '@/core/tools/tool-inputs'
import { FOCUS_SPEC } from '@/core/tools/tool-option-number-specs'
import { resolvedNumberValue } from '@/core/tools/tool-option-resolve'
import type { ToolNumberSpec, ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { BlurFocusRow } from '@/features/tools/blur-focus-row'
import { PanelToolOption } from '@/features/tools/panel-tool-option'

import { focusRangeOf, strengthOptionOf } from './use-video-tool-settings'

interface VideoToolNumberSettingsProps {
  specs: readonly ToolNumberSpec[]
  inputs: ToolInputs
  source: ToolAvailabilityEntry | null
  onFocusChange: (value: number) => void
  onAutoFocus: () => void
  onStrengthChange: (name: string, value: ToolOptionValue) => void
}

/**
 * Slider controls for the numeric tool options in the video panel.
 */
export function VideoToolNumberSettings(props: VideoToolNumberSettingsProps) {
  const { specs, inputs, source } = props

  return (
    <div className="flex gap-2">
      {specs.map((spec) => {
        if (spec.id === 'focus') {
          const focus = resolvedNumberValue({ spec: FOCUS_SPEC, source, inputs })
          const range = focusRangeOf(source)

          return (
            <div key={spec.id} className="min-w-0 flex-1">
              <BlurFocusRow
                focus={focus ?? range.defaultValue ?? 50}
                isAuto={isNil(focus)}
                range={range}
                onFocusChange={props.onFocusChange}
                onAuto={props.onAutoFocus}
              />
            </div>
          )
        }

        const value = resolvedNumberValue({ spec, source, inputs })

        return (
          <div key={spec.id} className="min-w-0 flex-1">
            <PanelToolOption
              option={strengthOptionOf(spec, source)}
              value={value}
              onChange={props.onStrengthChange}
            />
          </div>
        )
      })}
    </div>
  )
}
