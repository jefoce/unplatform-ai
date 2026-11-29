'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { accentSurfaceClass } from '@/ui/accent-button'
import { Tooltip } from '@/ui/Tooltip'

import { buttonContent, priceHint } from './generate-button-content'

type GenerateButtonVariant = 'panel' | 'compact'

interface GenerateButtonProps {
  variant?: GenerateButtonVariant
  onGenerate: () => void
  isGenerating: boolean
  isPriceLoading: boolean
  disabled: boolean
  error?: string
  price: number | null
  isPriceVisible?: boolean
  listPrice?: number | null
  discount?: number
  isApproximate?: boolean
  label?: string
  activityText?: string | null
}

const WRAPPER_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'block w-full',
  compact: 'block shrink-0',
}

const BUTTON_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'h-12 w-full gap-2 px-4 text-base font-semibold disabled:pointer-events-none',
  compact: 'h-20 w-30 flex-col gap-1',
}

interface TooltipTextParams {
  isDisabled: boolean
  error?: string
  hint: string | null
}

function tooltipText(params: TooltipTextParams): string | null {
  const { isDisabled, error, hint } = params

  if (isDisabled) {
    return error ?? hint
  }

  return hint
}

function describedBy(ids: string[]): string | undefined {
  if (ids.length === 0) {
    return undefined
  }

  return ids.join(' ')
}

function busyValue(isWorking: boolean): boolean | undefined {
  if (isWorking) {
    return true
  }

  return undefined
}

function toolBarPrimaryAttr(isTool: boolean): string | undefined {
  if (isTool) {
    return ''
  }

  return undefined
}

interface HintForToolParams {
  isPriceLoading: boolean
  price: number | null
}

function hintForTool(isTool: boolean, params: HintForToolParams) {
  if (isTool) {
    return null
  }

  return priceHint(params)
}

function hintElement(text: string | null | undefined, hintId: string) {
  if (isNil(text)) {
    return null
  }

  return (
    <span id={hintId} className="sr-only">
      {text}
    </span>
  )
}

/**
 * Primary generate action with price, validation tooltip and in-flight spinner.
 */
export function GenerateButton(props: GenerateButtonProps) {
  const {
    variant = 'panel',
    isGenerating,
    isPriceLoading,
    disabled: isDisabled,
    error,
    price,
    label,
    activityText,
  } = props

  const isPriceVisible = props.isPriceVisible !== false
  const isTool = !isNil(label)
  const toolBarPrimary = toolBarPrimaryAttr(isTool)

  const hint = hintForTool(isTool, { isPriceLoading, price })
  const isWorking = isGenerating || isPriceLoading
  const isBlocked = isDisabled || !isNil(hint)
  const errorId = useId()
  const hintId = useId()

  const describedIds: string[] = []

  if (!isNil(error)) {
    describedIds.push(errorId)
  }

  if (!isNil(hint)) {
    describedIds.push(hintId)
  }

  return (
    <Tooltip content={tooltipText({ isDisabled, error, hint })}>
      <span className={WRAPPER_CLASSES[variant]} data-landmark="generate-action">
        <button
          type="button"
          onClick={props.onGenerate}
          disabled={isBlocked || isGenerating}
          data-tool-bar-primary={toolBarPrimary}
          aria-busy={busyValue(isWorking)}
          aria-describedby={describedBy(describedIds)}
          className={cn(
            'flex items-center justify-center rounded-xl transition-transform duration-200',
            BUTTON_CLASSES[variant],
            accentSurfaceClass(isBlocked),
          )}
        >
          {buttonContent({
            isCompact: variant === 'compact',
            isBusy: isWorking,
            isDisabled,
            price,
            isPriceVisible,
            listPrice: props.listPrice ?? null,
            discount: props.discount ?? 0,
            isApproximate: props.isApproximate ?? false,
            label,
            activityText,
          })}
        </button>
        {hintElement(error, errorId)}
        {hintElement(hint, hintId)}
      </span>
    </Tooltip>
  )
}
