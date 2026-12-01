'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { accentSurfaceClass } from '@/ui/accent-button'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import { buttonContent, priceHint } from './generate-button-content'

type GenerateButtonVariant = 'panel' | 'compact'

/**
 * Tool verb, live run text and the matching cancel action.
 */
interface ToolGenerateState {
  label: string
  activityText: string | null
  isRunning: boolean
  isFailed: boolean
  cancel: () => void
  dismiss: () => void
}

/**
 * Demo hook kind and the optional tool run state.
 */
interface DemoButtonState {
  kind?: 'video' | 'image'
  tool?: ToolGenerateState
  isLiquid?: boolean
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
  isPriceVisible?: boolean
  listPrice?: number | null
  discount?: number
  isApproximate?: boolean
}

const WRAPPER_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'block w-full',
  compact: 'block shrink-0',
}

const TOOL_WRAPPER_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'flex w-full items-center gap-2',
  compact: 'flex shrink-0 items-center gap-3',
}

const BUTTON_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'h-12 w-full gap-2 px-4 text-base font-semibold disabled:pointer-events-none',
  compact: 'h-8 min-w-8 gap-1.5 rounded-control px-2.5',
}

const TOOL_BUTTON_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'min-w-0 flex-1',
  compact: '',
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

function wrapperClassOf(isTool: boolean, variant: GenerateButtonVariant): string {
  if (isTool) {
    return TOOL_WRAPPER_CLASSES[variant]
  }

  return WRAPPER_CLASSES[variant]
}

function buttonClassOf(isTool: boolean, variant: GenerateButtonVariant): string {
  if (!isTool) {
    return ''
  }

  return TOOL_BUTTON_CLASSES[variant]
}

function toolLabel(tool: ToolGenerateState | undefined): string | undefined {
  if (isNil(tool)) {
    return undefined
  }

  return tool.label
}

function liquidSurfaceClass(isDisabled: boolean): string {
  if (isDisabled) {
    return 'text-disabled opacity-40 cursor-not-allowed'
  }

  return 'text-on-accent active:scale-[0.97]'
}

function surfaceOf(isLiquid: boolean, isBlocked: boolean): string {
  if (isLiquid) {
    return liquidSurfaceClass(isBlocked)
  }

  return accentSurfaceClass(isBlocked)
}

function toolActivityText(tool: ToolGenerateState | undefined): string | undefined {
  if (isNil(tool)) {
    return undefined
  }

  return tool.activityText ?? undefined
}

function cancelControl(tool: ToolGenerateState | undefined) {
  if (isNil(tool)) {
    return null
  }

  if (tool.isRunning) {
    return (
      <Button variant="secondary" size="md" onClick={tool.cancel}>
        Cancel
      </Button>
    )
  }

  if (tool.isFailed) {
    return (
      <Button variant="secondary" size="md" onClick={tool.dismiss}>
        Cancel
      </Button>
    )
  }

  return null
}

interface ContentParams {
  buttonProps: GenerateButtonProps
  variant: GenerateButtonVariant
  isWorking: boolean
  isDisabled: boolean
  isPriceVisible: boolean
  tool: ToolGenerateState | undefined
}

function contentOf(params: ContentParams) {
  const { buttonProps, variant, isWorking, isDisabled, isPriceVisible, tool } = params

  return buttonContent({
    isCompact: variant === 'compact',
    isBusy: isWorking,
    isDisabled,
    price: buttonProps.price,
    isPriceVisible,
    listPrice: buttonProps.listPrice ?? null,
    discount: buttonProps.discount ?? 0,
    isApproximate: buttonProps.isApproximate ?? false,
    label: toolLabel(tool),
    activityText: toolActivityText(tool),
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
  } = props

  const tool = demo?.tool
  const isPriceVisible = props.isPriceVisible !== false
  const isTool = !isNil(tool)
  const toolBarPrimary = toolBarPrimaryAttr(isTool)

  const hint = hintForTool(isTool, { isPriceLoading, price })
  const isWorking = isGenerating || isPriceLoading
  const isBlocked = isDisabled || !isNil(hint)
  const errorId = useId()
  const hintId = useId()
  const isLiquid = props.demo?.isLiquid === true
  const surfaceClass = surfaceOf(isLiquid, isBlocked)

  const describedIds: string[] = []

  if (!isNil(error)) {
    describedIds.push(errorId)
  }

  if (!isNil(hint)) {
    describedIds.push(hintId)
  }

  return (
    <Tooltip content={tooltipText({ isDisabled, error, hint })}>
      <span className={wrapperClassOf(isTool, variant)} data-landmark="generate-action">
        <button
          type="button"
          onClick={props.onGenerate}
          disabled={buttonDisabled({ isBlocked, isTool, isGenerating })}
          data-demo-generate={demo?.kind}
          data-tool-bar-primary={toolBarPrimary}
          aria-busy={busyValue(isWorking)}
          aria-describedby={describedBy(describedIds)}
          className={cn(
            'flex items-center justify-center rounded-xl transition-transform duration-200',
            BUTTON_CLASSES[variant],
            buttonClassOf(isTool, variant),
            surfaceClass,
          )}
        >
          {contentOf({ buttonProps: props, variant, isWorking, isDisabled, isPriceVisible, tool })}
        </button>
        {cancelControl(tool)}
        {hintElement(error, errorId)}
        {hintElement(hint, hintId)}
      </span>
    </Tooltip>
  )
}
