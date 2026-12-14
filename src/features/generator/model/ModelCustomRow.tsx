'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'
import { Clock, Monitor, TriangleAlert, Volume2 } from 'lucide-react'

import { CATALOG_CHECKING_REASON, CATALOG_STALE_REASON } from '@/core/catalog'
import { fromPriceText } from '@/core/pricing/from-price'
import { cn } from '@/lib/cn'
import { EndpointBadge } from '@/ui/EndpointBadge'
import { Tooltip } from '@/ui/Tooltip'

import { MODEL_ROW_CLASSES, modelRowStateClasses } from './model-row-classes'
import type { ModelRowProps } from './model-row-props'
import { ModelBadge } from './ModelBadge'
import { ModelDescription } from './ModelDescription'
import { ModelReasonLine } from './ModelReasonLine'
import { ModelRowCheck } from './ModelRowCheck'
import { ModelRowIcon } from './ModelRowIcon'
import type { PickerRow } from './picker-groups'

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

function rowPrice(row: PickerRow, state: RowState): string {
  if (state === 'unreachable' || state === 'checking' || row.priceText === '') {
    return fromPriceText(null)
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
 * ComfyUI row: endpoint badge in the icon tile, then title, state and description.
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
  const warningHint = state === 'stale' ? CATALOG_STALE_REASON : reason
  const reasonId = useId()
  const hasReasonLine = state === 'invalid' && reason !== ''
  const describedBy = hasReasonLine ? reasonId : undefined
  const title = state === 'unreachable' ? reason : model.title
  const hasDisabledReason = state === 'unreachable' && reason !== ''
  const disabledTitle = hasDisabledReason ? reason : undefined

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
      title={disabledTitle}
      className={cn(
        MODEL_ROW_CLASSES,
        modelRowStateClasses(isSelected, isBlocked),
        isBlocked && 'opacity-50',
      )}
    >
      <ModelRowIcon>{!isNil(model.badge) && <EndpointBadge badge={model.badge} />}</ModelRowIcon>
      <span className="min-w-0 flex-1">
        <span className="flex w-full items-center gap-2">
          <span
            title={title}
            data-model-title
            className="min-w-0 flex-1 truncate text-sm font-medium whitespace-nowrap"
          >
            {model.title}
            {!isNil(note) && <span className="ml-1 text-fg-2">{note}</span>}
          </span>
          {state === 'stale' && (
            <Tooltip content={warningHint}>
              <span tabIndex={0} aria-label={warningHint} className="shrink-0 text-amber">
                <TriangleAlert size={14} aria-hidden />
              </span>
            </Tooltip>
          )}
          <span data-price-slot className="ml-auto shrink-0 text-xs whitespace-nowrap text-fg-2">
            {price}
          </span>
        </span>
        {model.mediaKind === 'image' && <ModelDescription description={model.description} />}
        {hasReasonLine && <ModelReasonLine id={reasonId} reason={reason} />}
        {model.mediaKind === 'video' && (
          <span className="mt-1 flex flex-wrap gap-1">
            <ModelBadge icon={Monitor} text={model.resolutionText} />
            <ModelBadge icon={Clock} text={model.durationText} />
            {model.hasAudio && <ModelBadge icon={Volume2} label="Audio" />}
          </span>
        )}
      </span>
      <ModelRowCheck isSelected={isSelected} />
    </button>
  )
}
