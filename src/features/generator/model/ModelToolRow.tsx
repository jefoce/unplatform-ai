'use client'

import { isNil } from 'lodash-es'
import { Check, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

import type { ModelRowProps } from './model-row-props'
import { ModelDescription } from './ModelDescription'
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
      className={cn(
        'flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-hover-strong',
        isSelected && 'bg-hover-strong',
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-2">
        {Icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium whitespace-nowrap">
            {model.title}
          </span>
        </span>
        <ModelDescription description={model.description} />
      </span>
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        <Check size={14} className={cn('text-accent', !isSelected && 'invisible')} />
      </span>
    </button>
  )
}
