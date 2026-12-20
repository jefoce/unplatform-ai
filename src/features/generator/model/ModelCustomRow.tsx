'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'
import { Clock, Monitor, TriangleAlert, Volume2 } from 'lucide-react'

import { CATALOG_CHECKING_REASON, CATALOG_STALE_REASON } from '@/core/catalog'
import { CUSTOM_NOT_SERVED_MESSAGE } from '@/core/providers/custom-messages'
import { Tooltip } from '@/ui/Tooltip'

import { MODEL_BADGE_ROW_CLASSES } from './model-row-classes'
import type { ModelRowProps } from './model-row-props'
import { ModelBadge } from './ModelBadge'
import { ModelDescription } from './ModelDescription'
import { ModelReasonLine } from './ModelReasonLine'
import { ModelRowFrame } from './ModelRowFrame'
import { ModelRowTitle } from './ModelRowTitle'
import type { PickerRow } from './picker-groups'
import { ProviderFailingWarning } from './ProviderFailingWarning'

const ENDPOINT_BADGE_CLASSES = 'font-mono font-medium text-fg'
const ENDPOINT_BADGE_STYLE = { fontSize: '11px', lineHeight: '14px' }

interface ModelCustomRowProps extends ModelRowProps {
  model: PickerRow
}

type RowState = 'ok' | 'stale' | 'invalid' | 'missing' | 'checking' | 'unreachable'

function rowState(row: PickerRow): RowState {
  if (row.status === 'invalid') {
    return 'invalid'
  }

  if (row.status === 'missing') {
    return 'missing'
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

function rowNote(state: RowState): string | null {
  if (state === 'missing') {
    return CUSTOM_NOT_SERVED_MESSAGE
  }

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
    state === 'unreachable' || state === 'checking' || state === 'invalid' || state === 'missing'

  const note = rowNote(state)
  const reason = model.reason ?? ''
  const warningHint = state === 'stale' ? CATALOG_STALE_REASON : reason
  const reasonId = useId()
  const hasReasonLine = state === 'invalid' && reason !== ''
  const describedBy = hasReasonLine ? reasonId : undefined
  const title = state === 'unreachable' ? reason : model.title
  const hasDisabledReason = (state === 'unreachable' || state === 'missing') && reason !== ''
  const disabledTitle = hasDisabledReason ? reason : undefined

  return (
    <ModelRowFrame
      modelId={model.id}
      isSelected={isSelected}
      isBlocked={isBlocked}
      headerAlign="center"
      button={{
        toolKind: undefined,
        describedBy,
        title: disabledTitle,
        hasBlockedOpacity: true,
      }}
      icon={
        !isNil(model.badge) && (
          <span data-endpoint-badge className={ENDPOINT_BADGE_CLASSES} style={ENDPOINT_BADGE_STYLE}>
            {model.badge}
          </span>
        )
      }
      title={
        <ModelRowTitle label={model.title} hint={title}>
          {!isNil(note) && <span className="ml-1 text-fg-2">{note}</span>}
        </ModelRowTitle>
      }
      headerExtra={
        state === 'stale' && (
          <Tooltip content={warningHint}>
            <span tabIndex={0} aria-label={warningHint} className="shrink-0 text-amber">
              <TriangleAlert size={14} aria-hidden />
            </span>
          </Tooltip>
        )
      }
      price={
        <span className="ml-auto shrink-0 text-xs whitespace-nowrap text-fg-2" data-price-slot>
          {model.priceText}
        </span>
      }
      onSelect={props.onSelect}
    >
      {model.mediaKind === 'image' && <ModelDescription description={model.description} />}
      {hasReasonLine && <ModelReasonLine id={reasonId} reason={reason} />}
      {model.mediaKind === 'video' && (
        <span className={MODEL_BADGE_ROW_CLASSES}>
          <ModelBadge icon={Monitor} text={model.resolutionText} />
          <ModelBadge icon={Clock} text={model.durationText} />
          {model.hasAudio && <ModelBadge icon={Volume2} label="Audio" />}
        </span>
      )}
      <ProviderFailingWarning modelId={model.id} className="mt-1" />
    </ModelRowFrame>
  )
}
