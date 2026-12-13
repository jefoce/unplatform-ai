'use client'

import { isNil } from 'lodash-es'
import { Clock, Monitor, Volume2 } from 'lucide-react'

import type { VideoPreset } from '@/core/presets/video/types'
import { ModelIcon } from '@/features/shared/ModelIcon'
import { cn } from '@/lib/cn'

import { MODEL_ROW_CLASSES, modelRowStateClasses } from './model-row-classes'
import { isBlockedEntry, type ModelRowProps } from './model-row-props'
import { ModelBadge } from './ModelBadge'
import { ModelRowCheck } from './ModelRowCheck'
import { ModelRowIcon } from './ModelRowIcon'
import { ModelVideoPrice } from './ModelVideoPrice'
import { videoBadgeText } from './picker-groups'
import { PRESET_ICONS } from './preset-icon'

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
  const Icon = PRESET_ICONS[model.icon]
  const badges = videoBadgeText(preset, preset.defaultAspectRatio)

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
      className={cn(MODEL_ROW_CLASSES, modelRowStateClasses(isSelected, isBlocked))}
    >
      <ModelRowIcon>
        <ModelIcon
          family={preset.family}
          modelId={model.id}
          title={model.title}
          size={18}
          fallback={<Icon size={18} />}
        />
      </ModelRowIcon>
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
        {isBlocked && !isNil(reason) && (
          <span className="mt-1 block text-xs text-fg-2">{reason}</span>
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
