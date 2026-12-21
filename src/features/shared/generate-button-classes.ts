import { cn } from '@/lib/cn'

export type GenerateButtonVariant = 'panel' | 'compact'

const WRAPPER_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'block w-full',
  compact: 'block shrink-0',
}

const TOOL_WRAPPER_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'flex w-full items-center gap-2',
  compact: 'flex shrink-0 items-center gap-3 self-center',
}

const BUTTON_CLASSES: Record<GenerateButtonVariant, string> = {
  panel:
    'h-12 w-full gap-2 rounded-control px-4 text-base font-semibold disabled:pointer-events-none',
  compact: 'h-12.5 min-w-8 gap-1.5 rounded-control px-2.5 text-xs',
}

const ANCHOR_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'block',
  compact: 'block -mt-6',
}

const TOOL_ANCHOR_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'block min-w-0 flex-1',
  compact: 'block -mt-6',
}

const TOOL_BUTTON_CLASSES: Record<GenerateButtonVariant, string> = {
  panel: 'min-w-0 flex-1',
  compact: '',
}

export function wrapperClassOf(isTool: boolean, variant: GenerateButtonVariant): string {
  if (isTool) {
    return TOOL_WRAPPER_CLASSES[variant]
  }

  return WRAPPER_CLASSES[variant]
}

export function anchorClassOf(isTool: boolean, variant: GenerateButtonVariant): string {
  if (isTool) {
    return TOOL_ANCHOR_CLASSES[variant]
  }

  return ANCHOR_CLASSES[variant]
}

export function buttonClassOf(isTool: boolean, variant: GenerateButtonVariant): string {
  if (!isTool) {
    return BUTTON_CLASSES[variant]
  }

  return cn(BUTTON_CLASSES[variant], TOOL_BUTTON_CLASSES[variant])
}
