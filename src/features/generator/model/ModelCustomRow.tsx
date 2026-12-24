'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'
import { Clock, Monitor, TriangleAlert, Volume2 } from 'lucide-react'

import { Tooltip } from '@/ui/Tooltip'

import { customRowView } from './custom-row-view'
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

/**
 * ComfyUI row: endpoint badge in the icon tile, then title, state and description.
 */
export function ModelCustomRow(props: ModelCustomRowProps) {
  const { model, selected: isSelected } = props
  const view = customRowView(model)
  const reasonId = useId()
  const describedBy = view.hasReasonLine ? reasonId : undefined

  return (
    <ModelRowFrame
      modelId={model.id}
      isSelected={isSelected}
      isBlocked={view.isBlocked}
      headerAlign="center"
      button={{
        toolKind: undefined,
        describedBy,
        title: view.disabledTitle,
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
        <ModelRowTitle label={model.title} hint={view.titleHint}>
          {!isNil(view.note) && <span className="ml-1 text-fg-2">{view.note}</span>}
        </ModelRowTitle>
      }
      headerExtra={
        !isNil(view.staleHint) && (
          <Tooltip content={view.staleHint}>
            <span tabIndex={0} aria-label={view.staleHint} className="shrink-0 text-amber">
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
      {view.hasReasonLine && <ModelReasonLine id={reasonId} reason={model.reason ?? ''} />}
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
