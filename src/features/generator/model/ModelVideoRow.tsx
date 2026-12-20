'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'
import { Clock, Monitor, Volume2 } from 'lucide-react'

import type { VideoPreset } from '@/core/presets/video/types'

import { iconFor } from './icon-for'
import { MODEL_BADGE_ROW_CLASSES, MODEL_REASON_CLASSES } from './model-row-classes'
import { isBlockedEntry, type ModelRowProps } from './model-row-props'
import { ModelBadge } from './ModelBadge'
import { ModelRowFrame } from './ModelRowFrame'
import { ModelRowTitle } from './ModelRowTitle'
import { ModelVideoPrice } from './ModelVideoPrice'
import { videoBadgeText } from './picker-groups'
import { ProviderFailingWarning } from './ProviderFailingWarning'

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

  return (
    <ModelRowFrame
      modelId={model.id}
      isSelected={isSelected}
      isBlocked={isBlocked}
      headerAlign="center"
      button={{
        toolKind: undefined,
        describedBy,
        title: undefined,
        hasBlockedOpacity: false,
      }}
      icon={iconFor(model)}
      title={
        <ModelRowTitle label={model.title} hint={model.title}>
          {null}
        </ModelRowTitle>
      }
      headerExtra={null}
      price={<ModelVideoPrice preset={preset} entry={entry} />}
      onSelect={props.onSelect}
    >
      {hasReason && (
        <span id={reasonId} className={MODEL_REASON_CLASSES}>
          {reason}
        </span>
      )}
      <span className={MODEL_BADGE_ROW_CLASSES}>
        <ModelBadge icon={Monitor} text={badges.resolutionText} />
        <ModelBadge icon={Clock} text={badges.durationText} />
        {preset.audio.supported && <ModelBadge icon={Volume2} label="Audio" />}
      </span>
      <ProviderFailingWarning modelId={model.id} className="mt-1" />
    </ModelRowFrame>
  )
}
