'use client'

import { isNil } from 'lodash-es'
import { Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'

import { ModelIcon } from '@/features/shared/ModelIcon'
import { cn } from '@/lib/cn'

import { MODEL_ROW_CLASSES, modelRowStateClasses } from './model-row-classes'
import type { ModelRowProps } from './model-row-props'
import { ModelDescription } from './ModelDescription'
import { ModelRowCheck } from './ModelRowCheck'
import { ModelRowIcon } from './ModelRowIcon'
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

  const handleSelect = (): void => {
    props.onSelect(model.id)
  }

  let Icon: ReactNode = <Sparkles size={18} aria-hidden />

  if (!isNil(model.toolIcon)) {
    Icon = model.toolIcon
  }

  return (
    <button
      type="button"
      data-demo-model={model.id}
      data-tool-picker-row={model.toolKind}
      onClick={handleSelect}
      aria-pressed={isSelected}
      className={cn(MODEL_ROW_CLASSES, modelRowStateClasses(isSelected, false))}
    >
      <ModelRowIcon>
        <ModelIcon isTool modelId={model.id} title={model.title} size={18} fallback={Icon} />
      </ModelRowIcon>
      <span className="min-w-0 flex-1">
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium whitespace-nowrap">
            {model.title}
          </span>
        </span>
        <ModelDescription description={model.description} />
      </span>
      <ModelRowCheck isSelected={isSelected} />
    </button>
  )
}
