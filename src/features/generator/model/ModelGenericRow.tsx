'use client'

import { isNil } from 'lodash-es'
import { Brush } from 'lucide-react'

import { maskTransportForPreset } from '@/core/mask/images'
import { findImagePreset } from '@/core/presets/image'

import { iconFor } from './icon-for'
import { MODEL_BADGE_ROW_CLASSES } from './model-row-classes'
import { isBlockedEntry, type ModelRowProps } from './model-row-props'
import { ModelBadge } from './ModelBadge'
import { ModelDescription } from './ModelDescription'
import { ModelImagePrice } from './ModelImagePrice'
import { ModelRowFrame } from './ModelRowFrame'
import { ModelRowTitle } from './ModelRowTitle'
import { ProviderFailingWarning } from './ProviderFailingWarning'

/**
 * Blocked rows show the catalog reason, healthy rows show the description.
 */
function noteOf(params: ModelRowProps, isBlocked: boolean): string | null {
  const { model, entry = null } = params

  if (isBlocked) {
    return entry?.reason ?? null
  }

  return model.description
}

/**
 * True when the image preset merges or paints masks natively.
 */
function hasNativeMask(id: string): boolean {
  const preset = findImagePreset(id)

  if (isNil(preset)) {
    return false
  }

  const transport = maskTransportForPreset(preset, 0)

  return transport === 'native-areas' || transport === 'native-union'
}

/**
 * Image or any non-video row, showing the adapter description and price text.
 */
export function ModelGenericRow(props: ModelRowProps) {
  const { model, entry = null, selected: isSelected } = props
  const isBlocked = isBlockedEntry(entry)
  const note = noteOf(props, isBlocked)

  return (
    <ModelRowFrame
      modelId={model.id}
      isSelected={isSelected}
      isBlocked={isBlocked}
      headerAlign="baseline"
      button={{
        toolKind: undefined,
        describedBy: undefined,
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
      price={<ModelImagePrice id={model.id} entry={entry} fallbackText={model.priceText} />}
      onSelect={props.onSelect}
    >
      {!isNil(note) && note !== '' && <ModelDescription description={note} />}
      {hasNativeMask(model.id) && (
        <span className={MODEL_BADGE_ROW_CLASSES}>
          <ModelBadge icon={Brush} text="Masks" />
        </span>
      )}
      <ProviderFailingWarning modelId={model.id} className="mt-1" />
    </ModelRowFrame>
  )
}
