'use client'

import { Scissors } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { cn } from '@/lib/cn'

const ITEM_CLASSES =
  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-fg transition hover:bg-hover'

interface ToolsMenuItemProps {
  source: ToolAvailabilityEntry
  onSelect: (source: ToolAvailabilityEntry) => void
}

/**
 * One background remover row in the stage Tools menu.
 */
export function ToolsMenuItem(props: ToolsMenuItemProps) {
  const { source } = props
  const isBuiltin = source.engine === 'builtin'
  const label = isBuiltin ? 'Remove background' : source.title
  const sourceKey = isBuiltin ? 'builtin' : source.modelId

  const handleSelect = () => {
    props.onSelect(source)
  }

  return (
    <button
      type="button"
      role="menuitem"
      data-matting-source={sourceKey}
      className={cn(ITEM_CLASSES, !isBuiltin && 'pl-4')}
      onClick={handleSelect}
    >
      <Scissors size={14} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {!isBuiltin && <span className="text-xxs text-fg-3">Custom</span>}
    </button>
  )
}
