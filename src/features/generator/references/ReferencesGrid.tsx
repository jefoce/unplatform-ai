'use client'

import type { SortingStrategy } from '@dnd-kit/sortable'
import type { ReactNode } from 'react'

import type { KindExtensions } from '@/core/media/media-kinds'
import type { VideoPreset } from '@/core/presets/video/types'
import {
  type ReferenceTileItem,
  ReferenceTileList,
} from '@/features/shared/references/ReferenceTileList'

import { AddReferenceTile } from './AddReferenceTile'
import { referenceCollisionDetection } from './reference-collision'
import { labelFor, noteFor } from './reference-notes'
import { ReferenceCounters } from './ReferenceCounters'
import { ReferenceDragOverlay } from './ReferenceDragOverlay'
import { ReferenceItem } from './ReferenceItem'
import { useReferencesGrid } from './use-references-grid'

interface ReferencesGridProps {
  preset: VideoPreset
  extensions?: KindExtensions
  max: number
  isUploadsLoading?: boolean
  onPick: () => void
}

/**
 * Grid tiles keep their natural slots, no transform shifting during drag.
 */
const noSortStrategy: SortingStrategy = () => {
  return null
}

/**
 * Sortable reference grid with counters and drag reorder.
 */
export function ReferencesGrid(props: ReferencesGridProps) {
  const { preset, extensions, max, isUploadsLoading } = props

  const grid = useReferencesGrid(preset)

  const tileItems = grid.order.map((id) => {
    return { id }
  })

  const handleRenderTile = (item: ReferenceTileItem) => {
    const { id } = item

    return (
      <ReferenceItem
        key={id}
        id={id}
        upload={grid.uploadsById[id]}
        label={labelFor(grid.slots, id)}
        note={noteFor({ id, planned: grid.planned })}
        isUploadsLoading={isUploadsLoading}
        previewUploads={grid.previewUploads}
        slots={grid.slots}
        extensions={extensions}
        onSelectSlot={grid.insertMention}
        onReplace={grid.replaceReference}
        onRemove={grid.removeReference}
      />
    )
  }

  let addTile: ReactNode

  if (max > 0) {
    addTile = <AddReferenceTile onPick={props.onPick} />
  }

  const overlay = (
    <ReferenceDragOverlay
      activeId={grid.activeId}
      activeSize={grid.activeSize}
      uploadsById={grid.uploadsById}
      planned={grid.planned}
      slots={grid.slots}
      previewUploads={grid.previewUploads}
      extensions={extensions}
      onSelectSlot={grid.insertMention}
      onReplace={grid.replaceReference}
      onRemove={grid.removeReference}
    />
  )

  return (
    <div className="h-full overflow-y-auto rounded-2xl glass-control p-4">
      <ReferenceCounters counts={grid.counts} preset={preset} plan={grid.plan} />

      <ReferenceTileList
        layout="grid"
        items={tileItems}
        addTile={addTile}
        renderTile={handleRenderTile}
        overlay={overlay}
        sortable={{
          order: grid.order,
          sensors: grid.sensors,
          collisionDetection: referenceCollisionDetection,
          strategy: noSortStrategy,
          onDragStart: grid.handleDragStart,
          onDragOver: grid.handleDragOver,
          onDragEnd: grid.handleDragEnd,
          onDragCancel: grid.handleDragCancel,
        }}
      />
    </div>
  )
}
