'use client'

import { useId } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { accentSurfaceClass } from '@/ui/accent-button'
import { Tooltip } from '@/ui/Tooltip'

import {
  anchorClassOf,
  buttonClassOf,
  type GenerateButtonVariant,
  wrapperClassOf,
} from './generate-button-classes'
import { buttonContent, isPriceBlocking, priceHint } from './generate-button-content'
import { isPriceReason } from './price-reason'

/**
 * Demo hook kind and whether this button runs a tool.
 */
interface DemoButtonState {
  kind?: 'video' | 'image'
  tool?: boolean
}

interface GenerateButtonPriceFlags {
  isVisible?: boolean
  isUnknown?: boolean
  isLearned?: boolean
  isApproximate?: boolean
}

interface GenerateButtonProps {
  variant?: GenerateButtonVariant
  demo?: DemoButtonState
  onGenerate: () => void
  isGenerating: boolean
  isPriceLoading: boolean
  disabled: boolean
  error?: string
  price: number | null
  listPrice?: number | null
  priceFlags?: GenerateButtonPriceFlags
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
  if (isEmpty(ids)) {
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
  isPriceUnknown: boolean
  isLearned: boolean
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

interface ContentParams {
  buttonProps: GenerateButtonProps
  variant: GenerateButtonVariant
  isWorking: boolean
  isBlocked: boolean
  isPriceVisible: boolean
}

interface ResolvedPriceFlags {
  isPriceVisible: boolean
  isPriceUnknown: boolean
  isLearned: boolean
  isApproximate: boolean
}

function resolvedPriceFlags(flags: GenerateButtonPriceFlags | undefined): ResolvedPriceFlags {
  const isLearned = flags?.isLearned ?? false

  return {
    isPriceVisible: flags?.isVisible !== false,
    isPriceUnknown: flags?.isUnknown ?? false,
    isLearned,
    isApproximate: flags?.isApproximate === true || isLearned,
  }
}

function contentOf(params: ContentParams) {
  const { buttonProps, variant, isWorking, isBlocked, isPriceVisible } = params
  const flags = resolvedPriceFlags(buttonProps.priceFlags)

  return buttonContent({
    isCompact: variant === 'compact',
    isBusy: isWorking,
    isBlocked,
    price: buttonProps.price,
    listPrice: buttonProps.listPrice ?? null,
    isPriceVisible,
    isPriceUnknown: flags.isPriceUnknown,
    isApproximate: flags.isApproximate,
  })
}

interface ButtonDisabledParams {
  isBlocked: boolean
  isTool: boolean
  isGenerating: boolean
}

function buttonDisabled(params: ButtonDisabledParams): boolean {
  const { isBlocked, isTool, isGenerating } = params

  if (isBlocked) {
    return true
  }

  return !isTool && isGenerating
}

interface ButtonBlockedParams {
  isDisabled: boolean
  isTool: boolean
  isGenerating: boolean
  isPriceLoading: boolean
  price: number | null
  isPriceUnknown: boolean
}

function isButtonBlocked(params: ButtonBlockedParams): boolean {
  const { isDisabled, isTool, isGenerating, isPriceLoading, price, isPriceUnknown } = params

  if (isDisabled) {
    return true
  }

  if (isTool) {
    return false
  }

  if (isGenerating) {
    return true
  }

  return isPriceBlocking({ isPriceLoading, price, isPriceUnknown })
}

/**
 * Primary generate action with price, validation tooltip and in-flight spinner.
 */
export function GenerateButton(props: GenerateButtonProps) {
  const {
    variant = 'panel',
    demo,
    isGenerating,
    isPriceLoading,
    disabled: isDisabled,
    error,
    price,
    priceFlags,
  } = props

  const isTool = demo?.tool === true
  const { isPriceVisible, isPriceUnknown, isLearned } = resolvedPriceFlags(priceFlags)
  const toolBarPrimary = toolBarPrimaryAttr(isTool)

  const hint = hintForTool(isTool, { isPriceLoading, price, isPriceUnknown, isLearned })
  const isPriceErrorHidden = isPriceLoading && isPriceReason(error)
  const shownError = isPriceErrorHidden ? undefined : error
  const isWorking = isGenerating || isPriceLoading

  const isBlocked = isButtonBlocked({
    isDisabled,
    isTool,
    isGenerating,
    isPriceLoading,
    price,
    isPriceUnknown,
  })

  const errorId = useId()
  const hintId = useId()
  const surfaceClass = accentSurfaceClass(isBlocked)

  const describedIds: string[] = []

  if (!isNil(shownError)) {
    describedIds.push(errorId)
  }

  if (!isNil(hint)) {
    describedIds.push(hintId)
  }

  return (
    <span className={wrapperClassOf(isTool, variant)} data-landmark="generate-action">
      <Tooltip content={tooltipText({ isDisabled, error: shownError, hint })} side="top">
        <span className={anchorClassOf(isTool, variant)}>
          <button
            type="button"
            onClick={props.onGenerate}
            disabled={buttonDisabled({ isBlocked, isTool, isGenerating })}
            data-demo-generate={demo?.kind}
            data-tool-bar-primary={toolBarPrimary}
            aria-busy={busyValue(isWorking)}
            aria-describedby={describedBy(describedIds)}
            className={cn(
              'flex items-center justify-center transition-transform duration-200',
              buttonClassOf(isTool, variant),
              surfaceClass,
            )}
          >
            {contentOf({
              buttonProps: props,
              variant,
              isWorking,
              isBlocked,
              isPriceVisible,
            })}
          </button>
        </span>
      </Tooltip>
      {hintElement(shownError, errorId)}
      {hintElement(hint, hintId)}
    </span>
  )
}
