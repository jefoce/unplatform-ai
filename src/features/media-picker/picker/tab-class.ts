import { cn } from '@/lib/cn'
import { SEGMENTED_ITEM_CLASSES } from '@/ui/segmented-control'

/**
 * Shared segmented item classes for picker tabs.
 */
export function tabClass(isActive: boolean): string {
  return cn(
    SEGMENTED_ITEM_CLASSES,
    'h-9 shrink-0 gap-1 px-3 text-xs font-semibold whitespace-nowrap',
    isActive && 'bg-hover-strong text-fg shadow-pill',
    !isActive && 'text-fg-2 hover:bg-hover hover:text-fg',
  )
}
