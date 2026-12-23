'use client'

import { isNil } from 'lodash-es'
import { Sparkles } from 'lucide-react'

import { isOneOf } from '@/core/guards'
import { getPreset } from '@/core/presets'
import type { VideoQuality } from '@/core/presets/video/types'
import { QualityOptionPopover } from '@/features/shared/QualityOptionPopover'

import { useGeneratorStore } from '../store/store'
import { SettingsTrigger } from './SettingsTrigger'

const QUALITY_LABELS = { low: 'Low', high: 'High', unknown: 'Unknown' } satisfies Record<
  VideoQuality,
  string
>

/**
 * Quality control for presets that list quality levels. Hidden otherwise.
 */
export function QualityPopover() {
  const quality = useGeneratorStore((state) => {
    return state.quality
  })

  const setQuality = useGeneratorStore((state) => {
    return state.setQuality
  })

  const preset = getPreset(
    useGeneratorStore((state) => {
      return state.presetId
    }),
  )

  if (isNil(preset.qualities)) {
    return null
  }

  const qualities = preset.qualities
  const value = quality ?? preset.defaultQuality

  if (isNil(value)) {
    return null
  }

  const handleValueChange = (next: string): void => {
    if (isOneOf(qualities, next)) {
      setQuality(next)
    }
  }

  const valueLabel = QUALITY_LABELS[value]

  return (
    <QualityOptionPopover
      options={qualities}
      labels={QUALITY_LABELS}
      value={value}
      onValueChange={handleValueChange}
      trigger={
        <SettingsTrigger ariaLabel={`Quality: ${valueLabel}`} tooltip={`Quality: ${valueLabel}`}>
          <span className="flex size-4 shrink-0 items-center justify-center">
            <Sparkles size={14} aria-hidden />
          </span>
          {valueLabel}
        </SettingsTrigger>
      }
    />
  )
}
