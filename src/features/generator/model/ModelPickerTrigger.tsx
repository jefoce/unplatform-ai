import { isNil } from 'lodash-es'
import { ChevronRight, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { CATALOG_STALE_REASON } from '@/core/catalog'
import { presetText } from '@/core/mlx/mlx-text'
import { discountFraction } from '@/core/pricing/format'
import { Chip } from '@/ui/Chip'
import { PopoverTrigger } from '@/ui/Popover'
import { discountLabel, type QuotePriceValues } from '@/ui/Price'
import { Tooltip } from '@/ui/Tooltip'

import { iconFor } from './icon-for'
import { PanelToolCardError } from './PanelToolCardError'
import type { PickerKind, PickerRow } from './picker-groups'
import { ProviderFailingWarning } from './ProviderFailingWarning'

const PANEL_TRIGGER_CLASSES =
  'flex w-full items-center justify-between rounded-control glass-control px-4 py-3 text-left hover:bg-hover-strong'

export type ModelPickerVariant = 'panel' | 'bar'

interface ModelPickerTriggerProps {
  model: PickerRow
  title: string
  kind: PickerKind
  variant?: ModelPickerVariant
  priceHint?: string | null
  toolError?: string | null
  quote?: QuotePriceValues | null
}

function isWarning(model: PickerRow): boolean {
  if (model.isCustom !== true || isNil(model.status)) {
    return false
  }

  return model.status !== 'available' || !isNil(model.reason)
}

/**
 * The fix hint for a selected stale model.
 * Null for every other state.
 */
function staleHint(model: PickerRow): string | null {
  if (model.status !== 'available' || isNil(model.reason)) {
    return null
  }

  return presetText(model.id, CATALOG_STALE_REASON)
}

function withPriceHint(trigger: ReactNode, priceHint?: string | null): ReactNode {
  if (isNil(priceHint)) {
    return trigger
  }

  return <Tooltip content={priceHint}>{trigger}</Tooltip>
}

function toolErrorOf(isTool: boolean, toolError: string | null | undefined): string | null {
  if (!isTool) {
    return null
  }

  if (isNil(toolError)) {
    return null
  }

  return toolError
}

function panelButtonClass(error: string | null): string {
  if (isNil(error)) {
    return PANEL_TRIGGER_CLASSES
  }

  return `${PANEL_TRIGGER_CLASSES} pb-10`
}

interface DiscountChipProps {
  label: string | null
}

function DiscountChip(props: DiscountChipProps) {
  const { label } = props

  if (isNil(label)) {
    return null
  }

  return <span className="text-xxs text-accent">{label}</span>
}

/**
 * Button that opens the model picker, with the custom endpoint badge.
 */
export function ModelPickerTrigger(props: ModelPickerTriggerProps) {
  const { model, title, kind, variant = 'panel', priceHint, toolError, quote } = props
  let discount = 0

  if (!isNil(quote)) {
    discount = discountFraction(quote.usd, quote.listUsd)
  }

  const label = discountLabel(discount)
  const hint = staleHint(model)
  const hasHint = !isNil(hint)
  const warningTabIndex = hasHint ? 0 : -1

  const warning = (
    <Tooltip content={hint}>
      <span
        tabIndex={warningTabIndex}
        aria-label={hint ?? undefined}
        className="shrink-0 text-amber"
      >
        <TriangleAlert size={12} aria-hidden />
      </span>
    </Tooltip>
  )

  if (variant === 'bar') {
    const icon = iconFor(model, 16)

    const trigger = (
      <PopoverTrigger asChild>
        <Chip
          size="bar"
          data-model-chip
          data-demo-model-trigger={kind}
          data-landmark="image-model-chip"
        >
          {icon}
          <span className="whitespace-nowrap">{title}</span>
          <ProviderFailingWarning modelId={model.id} />
          <DiscountChip label={label} />
          {isWarning(model) && warning}
          <ChevronRight size={12} className="shrink-0 text-fg-2" aria-hidden />
        </Chip>
      </PopoverTrigger>
    )

    return withPriceHint(trigger, priceHint)
  }

  const isTool = !isNil(model.toolKind)
  const kindLabel = isTool ? 'Tool' : 'Model'

  const error = toolErrorOf(isTool, toolError)

  const trigger = (
    <div className="relative" data-tool-card="">
      <PopoverTrigger asChild>
        <button
          type="button"
          data-model-chip
          data-demo-model-trigger={kind}
          className={panelButtonClass(error)}
        >
          <span className="flex flex-col">
            <span className="flex items-center gap-2 text-xs text-fg-2">
              {kindLabel}
              <DiscountChip label={label} />
            </span>
            <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
              {iconFor(model, 14)}
              {title}
              {isWarning(model) && warning}
              <ProviderFailingWarning modelId={model.id} />
            </span>
          </span>
          <ChevronRight size={16} className="text-fg-2" aria-hidden />
        </button>
      </PopoverTrigger>
      <PanelToolCardError message={error} />
    </div>
  )

  return withPriceHint(trigger, priceHint)
}
