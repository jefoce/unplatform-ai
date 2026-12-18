'use client'

import { type ReactNode } from 'react'

import type { KindExtensions } from '@/core/media/media-kinds'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { VideoPreset } from '@/core/presets/video/types'
import {
  type ReferenceTileItem,
  ReferenceTileList,
} from '@/features/shared/references/ReferenceTileList'

import { AddReferenceTile } from './AddReferenceTile'
import { labelFor, noteFor } from './reference-notes'
import { ReferenceCounters } from './ReferenceCounters'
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
 * Sortable reference grid with counters and pointer reorder.
 */
export function ReferencesGrid(props: ReferencesGridProps) {
  const { preset, extensions, max, isUploadsLoading } = props

  const grid = useReferencesGrid(preset)

  const relinkKinds: MediaKind[] = MEDIA_KINDS.filter((kind) => {
    return preset.references[kind] > 0
  })

  const tileItems = grid.reorder.order.map((id) => {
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
        relinkKinds={relinkKinds}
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

  return (
    <div className="min-h-36 concentric glass-control p-4">
      <ReferenceCounters counts={grid.counts} preset={preset} plan={grid.plan} />

      <ReferenceTileList
        layout="grid"
        items={tileItems}
        addTile={addTile}
        renderTile={handleRenderTile}
        reorder={grid.reorder}
        className="[--inset:1rem] [--r-outer:calc(var(--radius-panel)-0.5rem)]"
      />
    </div>
  )
}
