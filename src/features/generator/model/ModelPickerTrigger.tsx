import { isNil } from 'lodash-es'
import { ChevronRight, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { Chip } from '@/ui/Chip'
import { PopoverTrigger } from '@/ui/Popover'
import { discountLabel } from '@/ui/Price'

import type { PickerKind, PickerRow } from './picker-groups'
import { PRESET_ICONS } from './preset-icon'

export type ModelPickerVariant = 'panel' | 'bar'

interface ModelPickerTriggerProps {
  model: PickerRow
  title: string
  discount: number
  kind: PickerKind
  variant?: ModelPickerVariant
}

function isWarning(model: PickerRow): boolean {
  return model.isCustom === true && !isNil(model.status) && model.status !== 'available'
}

/** Button that opens the model picker, with the custom endpoint badge. */
export function ModelPickerTrigger(props: ModelPickerTriggerProps) {
  const { model, title, discount, kind, variant = 'panel' } = props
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

  const isTool = !isNil(model.toolIcon)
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
