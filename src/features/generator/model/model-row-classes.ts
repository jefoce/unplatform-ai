import { cn } from '@/lib/cn'

/**
 * Row shell shared by every model picker row.
 */
export const MODEL_ROW_CLASSES = 'flex w-full items-center gap-3 rounded-control p-2 text-left'

/**
 * Icon tile at the left of a model row.
 */
export const MODEL_ICON_CLASSES =
  'flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-2 text-fg-2'

/**
 * Selected check slot at the right of a model row.
 */
export const MODEL_CHECK_CLASSES = 'flex size-3.5 shrink-0 items-center justify-center'

/**
 * Title text slot inside a model row header.
 */
export const MODEL_TITLE_CLASSES = 'min-w-0 flex-1 truncate text-sm font-medium whitespace-nowrap'

/**
 * Tool row title without a price column to flex against.
 */
export const MODEL_TOOL_TITLE_CLASSES = 'min-w-0 truncate text-sm font-medium whitespace-nowrap'

/**
 * Capability badge row under a model row header.
 */
export const MODEL_BADGE_ROW_CLASSES = 'mt-1 flex flex-wrap gap-1'

/**
 * Blocked or failed reason line under a model row header.
 */
export const MODEL_REASON_CLASSES = 'mt-1 block text-xs text-fg-2'

export type ModelRowHeaderAlign = 'center' | 'baseline'

/**
 * Header row classes, baseline aligned for plain model names and centered with prices.
 */
export const MODEL_HEADER_CLASSES = {
  center: 'flex w-full items-center gap-2',
  baseline: 'flex w-full items-baseline gap-2',
} satisfies Record<ModelRowHeaderAlign, string>

/**
 * Selected row fill for a mouse hover or the active model.
 */
export function modelRowStateClasses(isSelected: boolean, isBlocked: boolean): string {
  return cn(!isBlocked && 'hover:bg-hover-strong', isSelected && 'bg-hover-strong')
}

/**
 * Check icon tint, hidden while the row is not selected.
 */
export function modelCheckIconClasses(isSelected: boolean): string {
  return cn('text-accent', !isSelected && 'invisible')
}
