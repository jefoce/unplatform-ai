'use client'

import { compact, isNil } from 'lodash-es'

import { getPreset } from '@/core/presets'
import { formatSecondsExact } from '@/lib/format'

import { ResolutionPopover } from '../options/ResolutionPopover'
import { useGeneratorStore } from '../store/store'
import { useEditClip } from './use-edit-clip'

/**
 * An edit follows its clip, so length and shape are plain text and only a size can be picked.
 */
export function EditSettings() {
  const { clip } = useEditClip()

  const preset = getPreset(
    useGeneratorStore((state) => {
      return state.presetId
    }),
  )

  const hasResolution = preset.edit?.hasResolution === true
  let length: string | null = null
  let limit: string | null = null

  if (!isNil(clip?.durationSec)) {
    length = formatSecondsExact(clip.durationSec)
  }

  if (!hasResolution) {
    limit = `up to ${preset.defaultResolution}`
  }

  const facts = compact([length, 'shape from the clip', limit])

  return (
    <div data-edit-settings="" className="mt-2 flex items-center gap-2 px-1">
      <p className="min-w-0 flex-1 text-xs text-fg-2">{facts.join(' · ')}</p>
      {hasResolution && <ResolutionPopover />}
    </div>
  )
}
