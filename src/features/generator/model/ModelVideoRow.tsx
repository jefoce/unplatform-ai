'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'
import { Clock, Monitor, Volume2 } from 'lucide-react'

import type { VideoPreset } from '@/core/presets/video/types'
import { cn } from '@/lib/cn'

import { iconFor } from './icon-for'
import { MODEL_ROW_CLASSES, modelRowStateClasses } from './model-row-classes'
import { isBlockedEntry, type ModelRowProps } from './model-row-props'
import { ModelBadge } from './ModelBadge'
import { ModelRowCheck } from './ModelRowCheck'
import { ModelRowIcon } from './ModelRowIcon'
import { ModelVideoPrice } from './ModelVideoPrice'
import { videoBadgeText } from './picker-groups'

interface ModelVideoRowProps extends ModelRowProps {
  preset: VideoPreset
}

/**
 * Video row with capability badges and the live rate.
 */
export function ModelVideoRow(props: ModelVideoRowProps) {
  const { model, preset, entry, selected: isSelected } = props
  const reason = entry?.reason ?? null
  const isBlocked = isBlockedEntry(entry)
  const badges = videoBadgeText(preset, preset.defaultAspectRatio)
  const reasonId = useId()
  const hasReason = isBlocked && !isNil(reason)
  const describedBy = hasReason ? reasonId : undefined

  const handleSelect = (): void => {
    if (isBlocked) {
      return
    }

    props.onSelect(model.id)
  }

  return (
    <button
      type="button"
      data-demo-model={model.id}
      onClick={handleSelect}
      disabled={isBlocked}
      aria-pressed={isSelected}
      aria-describedby={describedBy}
      className={cn(MODEL_ROW_CLASSES, modelRowStateClasses(isSelected, isBlocked))}
    >
      <ModelRowIcon>{iconFor(model)}</ModelRowIcon>
      <span className="min-w-0 flex-1">
        <span className="flex w-full items-center gap-2">
          <span
            data-model-title
            title={model.title}
            className="min-w-0 flex-1 truncate text-sm font-medium whitespace-nowrap"
          >
            {model.title}
          </span>
          <ModelVideoPrice preset={preset} entry={entry} />
        </span>
        {hasReason && (
          <span id={reasonId} className="mt-1 block text-xs text-fg-2">
            {reason}
          </span>
        )}
        <span className="mt-1 flex flex-wrap gap-1">
          <ModelBadge icon={Monitor} text={badges.resolutionText} />
          <ModelBadge icon={Clock} text={badges.durationText} />
          {preset.audio.supported && <ModelBadge icon={Volume2} label="Audio" />}
        </span>
      </span>
      <ModelRowCheck isSelected={isSelected} />
    </button>
  )
}
