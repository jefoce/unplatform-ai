'use client'

import { isNil } from 'lodash-es'
import { Check, Clock, Monitor, TriangleAlert, Volume2 } from 'lucide-react'

import { CATALOG_CHECKING_REASON } from '@/core/catalog'
import { cn } from '@/lib/cn'
import { EndpointBadge } from '@/ui/EndpointBadge'
import { Tooltip } from '@/ui/Tooltip'

import type { ModelRowProps } from './model-row-props'
import { ModelBadge } from './ModelBadge'
import { ModelDescription } from './ModelDescription'
import { ModelReasonLine } from './ModelReasonLine'
import type { PickerRow } from './picker-groups'
import { PRESET_ICONS } from './preset-icon'

interface ModelCustomRowProps extends ModelRowProps {
  model: PickerRow
}

type RowState = 'ok' | 'stale' | 'invalid' | 'checking' | 'unreachable'

function rowState(row: PickerRow): RowState {
  if (row.status === 'invalid') {
    return 'invalid'
  }

  if (row.status === 'unverified' && row.reason === CATALOG_CHECKING_REASON) {
    return 'checking'
  }

  if (row.status === 'unverified') {
    return 'unreachable'
  }

  if (row.status === 'available' && !isNil(row.reason)) {
    return 'stale'
  }

  return 'ok'
}

function rowPrice(row: PickerRow, state: RowState): string | null {
  if (state === 'unreachable' || state === 'checking' || row.priceText === '') {
    return null
  }

  return row.priceText
}

function rowNote(state: RowState): string | null {
  if (state === 'unreachable') {
    return '(unreachable)'
  }

  if (state === 'checking') {
    return null
  }

  return null
}

/**
 * ComfyUI row: icon tile, title, badge, state, and description or capability badges.
 */
// eslint-disable-next-line complexity -- one row owns badge, checking state, price and tooltip
export function ModelCustomRow(props: ModelCustomRowProps) {
  const { model, selected: isSelected } = props
  const state = rowState(model)

  const isBlocked =
    state === 'unreachable' ||
    state === 'checking' ||
    state === 'invalid' ||
    model.status === 'missing'

  const price = rowPrice(model, state)
  const note = rowNote(state)
  const reason = model.reason ?? ''
  const Icon = PRESET_ICONS[model.icon]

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
      className={cn(
        'flex w-full items-center gap-3 rounded-lg p-2 text-left',
        !isBlocked && 'hover:bg-white/6',
        isSelected && 'bg-white/6',
        isBlocked && 'opacity-50',
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/5 text-fg-2">
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium whitespace-nowrap">
            {model.title}
            {!isNil(note) && <span className="text-fg-2">{note}</span>}
          </span>
          {!isNil(model.badge) && <EndpointBadge badge={model.badge} />}
          {state === 'stale' && (
            <Tooltip content={reason}>
              <span tabIndex={0} aria-label={reason} className="shrink-0 text-amber">
                <TriangleAlert size={14} aria-hidden />
              </span>
            </Tooltip>
          )}
          {!isNil(price) && (
            <span className="ml-auto shrink-0 text-xs whitespace-nowrap text-fg-2">{price}</span>
          )}
        </span>
        {model.mediaKind === 'image' && <ModelDescription description={model.description} />}
        {state !== 'stale' && state !== 'checking' && !isNil(model.reason) && (
          <ModelReasonLine reason={model.reason} />
        )}
        {model.mediaKind === 'video' && (
          <span className="mt-1 flex flex-wrap gap-1">
            <ModelBadge icon={Monitor} text={model.resolutionText} />
            <ModelBadge icon={Clock} text={model.durationText} />
            {model.hasAudio && <ModelBadge icon={Volume2} label="Audio" />}
          </span>
        )}
      </span>
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        <Check size={14} className={cn('text-accent', !isSelected && 'invisible')} />
      </span>
    </button>
  )
}
