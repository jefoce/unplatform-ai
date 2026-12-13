import { isNil } from 'lodash-es'
import { ChevronRight, TriangleAlert } from 'lucide-react'

import { Chip } from '@/ui/Chip'
import { PopoverTrigger } from '@/ui/Popover'
import { discountLabel } from '@/ui/Price'

import { iconFor } from './icon-for'
import type { PickerKind, PickerRow } from './picker-groups'

export type ModelPickerVariant = 'panel' | 'bar'

interface ModelPickerTriggerProps {
  model: PickerRow
  title: string
  discount: number
  listRateText?: string | null
  kind: PickerKind
  variant?: ModelPickerVariant
}

function isWarning(model: PickerRow): boolean {
  return model.isCustom === true && !isNil(model.status) && model.status !== 'available'
}

/**
 * Button that opens the model picker, with the custom endpoint badge.
 */
export function ModelPickerTrigger(props: ModelPickerTriggerProps) {
  const { model, title, discount, listRateText, kind, variant = 'panel' } = props
  const label = discountLabel(discount)
  const hasWarning = isWarning(model)

  if (variant === 'bar') {
    const icon = iconFor(model, 16)

    return (
      <PopoverTrigger asChild>
        <Chip
          size="bar"
          data-model-chip
          data-demo-model-trigger={kind}
          data-landmark="image-model-chip"
        >
          {icon}
          <span className="whitespace-nowrap">{title}</span>
          {hasWarning && <TriangleAlert size={12} className="shrink-0 text-amber" aria-hidden />}
          <ChevronRight size={12} className="shrink-0 text-fg-2" aria-hidden />
        </Chip>
      </PopoverTrigger>
    )
  }

  const isTool = !isNil(model.toolKind)
  const kindLabel = isTool ? 'Tool' : 'Model'

  return (
    <PopoverTrigger asChild>
      <button
        type="button"
        data-model-chip
        data-demo-model-trigger={kind}
        className="flex w-full items-center justify-between rounded-control glass-control px-4 py-3 text-left hover:bg-hover-strong"
      >
        <span className="flex flex-col">
          <span className="flex items-center gap-2 text-xs text-fg-2">
            {kindLabel}
            {!isNil(listRateText) && <span className="text-fg-3 line-through">{listRateText}</span>}
            {!isNil(label) && <span className="text-xxs text-accent">{label}</span>}
          </span>
          <span className="flex items-center gap-1.5 text-sm font-medium">
            {iconFor(model, 14)}
            {title}
            {hasWarning && <TriangleAlert size={12} className="shrink-0 text-amber" aria-hidden />}
          </span>
        </span>
        <ChevronRight size={16} className="text-fg-2" aria-hidden />
      </button>
    </PopoverTrigger>
  )
}
