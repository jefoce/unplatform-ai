'use client'

import type { ReactNode, RefObject } from 'react'

import { cn } from '@/lib/cn'

import { type ReferenceReorder, ReferenceReorderContext } from './reference-reorder'

type ReferenceTileLayout = 'row' | 'grid' | 'quad'

export interface ReferenceTileItem {
  id: string
}

interface ReferenceTileListProps<T extends ReferenceTileItem> {
  items: T[]
  renderTile: (item: T) => ReactNode
  addTile?: ReactNode
  layout: ReferenceTileLayout
  reorder?: ReferenceReorder
  className?: string
  dataAttrs?: Record<string, string | undefined>
  containerRef?: RefObject<HTMLDivElement | null>
}

const LAYOUT_CLASSES = {
  row: 'flex h-16 items-start gap-2',
  grid: 'grid grid-cols-4 justify-center gap-2',
  quad: 'grid size-16 shrink-0 grid-cols-2 content-center justify-center gap-0.5',
} satisfies Record<ReferenceTileLayout, string>

/**
 * Reference tiles in a row, grid or quad, optionally reorderable by pointer.
 */
export function ReferenceTileList<T extends ReferenceTileItem>(props: ReferenceTileListProps<T>) {
  const { items, renderTile, addTile, layout, reorder, className, containerRef } = props

  const content = (
    <div ref={containerRef} className={cn(LAYOUT_CLASSES[layout], className)} {...props.dataAttrs}>
      {addTile}

      {items.map((item) => {
        return renderTile(item)
      })}
    </div>
  )

  if (!reorder) {
    return content
  }

  return (
    <ReferenceReorderContext.Provider value={reorder}>{content}</ReferenceReorderContext.Provider>
  )
}
