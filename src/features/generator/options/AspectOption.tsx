'use client'

import { isEmpty, isNil } from 'lodash-es'

import { aspectAllowed } from '@/core/media/output-size'
import type { AspectChoice, VideoPreset } from '@/core/presets/video/types'
import { Tooltip } from '@/ui/Tooltip'

import { AspectRow } from './AspectRow'

interface AspectOptionProps {
  option: AspectChoice
  selected: AspectChoice
  preset: VideoPreset
  resolution: string
  onSelect: (option: AspectChoice) => void
}

/**
 * Resolutions that hold the option, empty when it fits everywhere.
 */
function unavailableFor(option: AspectChoice, preset: VideoPreset): string[] {
  if (option === 'auto') {
    return []
  }

  return preset.resolutions.filter((candidate) => {
    return !isNil(preset.outputSizes?.[candidate]?.[option])
  })
}

/**
 * One aspect choice with its price availability and tooltip.
 */
export function AspectOption(props: AspectOptionProps) {
  const { option, selected, preset, resolution } = props
  const isAllowed = option === 'auto' || aspectAllowed({ preset, resolution, aspect: option })
  const onlyAt = unavailableFor(option, preset)
  const isReason = isAllowed || isEmpty(onlyAt)

  const reason = isReason ? null : `Only at ${onlyAt.join(', ')}`

  return (
    <Tooltip content={reason}>
      <span className="inline-flex w-full">
        <AspectRow
          option={option}
          isSelected={option === selected}
          isAllowed={isAllowed}
          onSelect={props.onSelect}
        />
      </span>
    </Tooltip>
  )
}
