'use client'

import { iconFor } from './icon-for'
import { MODEL_TOOL_TITLE_CLASSES } from './model-row-classes'
import type { ModelRowProps } from './model-row-props'
import { ModelDescription } from './ModelDescription'
import { ModelRowFrame } from './ModelRowFrame'
import type { PickerRow } from './picker-groups'

interface ModelToolRowProps extends ModelRowProps {
  model: PickerRow
}

/**
 * Tool row in the model picker: catalog icon, name and one-line description.
 * Tools carry no price, so the row reads as an action.
 */
export function ModelToolRow(props: ModelToolRowProps) {
  const { model, selected: isSelected } = props

  return (
    <ModelRowFrame
      modelId={model.id}
      isSelected={isSelected}
      isBlocked={false}
      headerAlign="center"
      button={{
        toolKind: model.toolKind,
        describedBy: undefined,
        title: undefined,
        hasBlockedOpacity: false,
      }}
      icon={iconFor(model)}
      title={<span className={MODEL_TOOL_TITLE_CLASSES}>{model.title}</span>}
      headerExtra={null}
      price={null}
      onSelect={props.onSelect}
    >
      <ModelDescription description={model.description} />
    </ModelRowFrame>
  )
}
