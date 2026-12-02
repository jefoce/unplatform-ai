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
