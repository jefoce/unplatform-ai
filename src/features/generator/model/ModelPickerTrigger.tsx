import { isNil } from 'lodash-es'
import { ChevronRight, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'
import { BAR_CONTROL_CLASSES } from '@/ui/Chip'
import { PopoverTrigger } from '@/ui/Popover'
import { discountLabel } from '@/ui/Price'

import type { PickerRow } from './picker-groups'
import { PRESET_ICONS } from './preset-icon'

export type ModelPickerVariant = 'panel' | 'bar'

interface ModelPickerTriggerProps {
  model: PickerRow
  title: string
  discount: number
  variant?: ModelPickerVariant
}

function isWarning(model: PickerRow): boolean {
  return model.isCustom === true && !isNil(model.status) && model.status !== 'available'
}

/** Button that opens the model picker, with the custom endpoint badge. */
export function ModelPickerTrigger(props: ModelPickerTriggerProps) {
  const { model, title, discount, variant = 'panel' } = props
  const label = discountLabel(discount)
  const hasWarning = isWarning(model)

  if (variant === 'bar') {
    const Icon = PRESET_ICONS[model.icon]
    const isCustom = model.isCustom === true

    let icon: ReactNode = null

    if (!isCustom) {
      icon = <Icon size={16} className="shrink-0 text-fg-2" aria-hidden />
    }

    if (!isNil(model.toolIcon)) {
      icon = model.toolIcon
    }

    return (
      <PopoverTrigger asChild>
        <button
          type="button"
          data-model-chip
          data-landmark="image-model-chip"
          className={cn(
            'flex shrink-0 items-center gap-1.5 px-2.5 text-left hover:bg-white/10',
            BAR_CONTROL_CLASSES,
          )}
        >
          {icon}
          <span className="whitespace-nowrap">{title}</span>
          {hasWarning && <TriangleAlert size={12} className="shrink-0 text-amber" aria-hidden />}
          <ChevronRight size={12} className="shrink-0 text-fg-2" aria-hidden />
        </button>
      </PopoverTrigger>
    )
  }

  const isTool = !isNil(model.toolIcon)
  const kindLabel = isTool ? 'Tool' : 'Model'

  return (
    <PopoverTrigger asChild>
      <button
        type="button"
        data-model-chip
        className="flex w-full items-center justify-between rounded-xl glass-control px-4 py-3 text-left hover:bg-hover-strong"
      >
        <span className="flex flex-col">
          <span className="flex items-center gap-2 text-xs text-fg-2">
            {kindLabel}
            {!isNil(label) && <span className="text-xxs text-accent">{label}</span>}
          </span>
          <span className="flex items-center gap-1.5 text-sm font-medium">
            {model.toolIcon}
            {title}
            {hasWarning && <TriangleAlert size={12} className="shrink-0 text-amber" aria-hidden />}
          </span>
        </span>
        <ChevronRight size={16} className="text-fg-2" aria-hidden />
      </button>
    </PopoverTrigger>
  )
}
