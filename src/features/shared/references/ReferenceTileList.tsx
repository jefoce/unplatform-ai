'use client'

import {
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type SensorDescriptor,
  type SensorOptions,
} from '@dnd-kit/core'
import { SortableContext, type SortingStrategy } from '@dnd-kit/sortable'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

type ReferenceTileLayout = 'row' | 'grid' | 'quad'

export interface SortableConfig {
  order: string[]
  sensors: SensorDescriptor<SensorOptions>[]
  collisionDetection: CollisionDetection
  strategy: SortingStrategy
  onDragStart: (event: DragStartEvent) => void
  onDragOver: (event: DragOverEvent) => void
  onDragEnd: (event: DragEndEvent) => void
  onDragCancel: () => void
}

export interface ReferenceTileItem {
  id: string
}

interface ReferenceTileListProps<T extends ReferenceTileItem> {
  items: T[]
  renderTile: (item: T) => ReactNode
  addTile?: ReactNode
  layout: ReferenceTileLayout
  sortable?: SortableConfig
  className?: string
  dataAttrs?: Record<string, string | undefined>
  overlay?: ReactNode
}

const LAYOUT_CLASSES = {
  row: 'flex h-16 items-center gap-2',
  grid: 'grid grid-cols-4 justify-center gap-2',
  quad: 'grid size-16 shrink-0 grid-cols-2 content-center justify-center gap-0.5',
} satisfies Record<ReferenceTileLayout, string>

/**
 * Reference tiles in a row, grid or quad, optionally sortable by dnd-kit.
 */
export function ReferenceTileList<T extends ReferenceTileItem>(props: ReferenceTileListProps<T>) {
  const { items, renderTile, addTile, layout, sortable, className, overlay } = props

  const content = (
    <div className={cn(LAYOUT_CLASSES[layout], className)} {...props.dataAttrs}>
      {addTile}

      {items.map((item) => {
        return renderTile(item)
      })}
    </div>
  )

  if (!sortable) {
    return content
  }

  return (
    <DndContext
      sensors={sortable.sensors}
      collisionDetection={sortable.collisionDetection}
      onDragStart={sortable.onDragStart}
      onDragOver={sortable.onDragOver}
      onDragEnd={sortable.onDragEnd}
      onDragCancel={sortable.onDragCancel}
    >
      <SortableContext items={sortable.order} strategy={sortable.strategy}>
        {content}
      </SortableContext>

      {overlay}
    </DndContext>
  )
}
