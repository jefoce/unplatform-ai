'use client'

import { type ReactNode, useRef } from 'react'
import { isNil } from 'lodash-es'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import type { KindExtensions } from '@/core/media/media-kinds'
import type { VideoPreset } from '@/core/presets/video/types'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { isHistoryRecordDrag } from '@/features/shared/pointer-drag-payload'
import {
  type ReferenceTileItem,
  ReferenceTileList,
} from '@/features/shared/references/ReferenceTileList'
import { toastError } from '@/lib/notify'
import { usePointerDropTarget } from '@/ui/use-pointer-drag'

import { linkRecordReference } from '../record-input'
import { useGeneratorStore } from '../store/store'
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
 * Accepts a history record or a picker tile.
 */
function acceptsReferenceDrop(payload: unknown): boolean {
  return isHistoryRecordDrag(payload) || isMediaDragPayload(payload)
}

/**
 * Adds a dropped history record or picker tile as a reference.
 */
function dropReference(payload: unknown): void {
  const run = async () => {
    try {
      if (isHistoryRecordDrag(payload)) {
        await linkRecordReference(payload.record, payload.versionId)

        return
      }

      if (!isMediaDragPayload(payload)) {
        return
      }

      const upload = await resolveMediaDrag(payload)

      if (!isNil(upload)) {
        useGeneratorStore.getState().addReferences([upload])
      }
    } catch (error) {
      toastError(error, 'Could not add this reference')
    }
  }

  void run()
}

/**
 * Sortable reference grid with counters and pointer reorder.
 */
export function ReferencesGrid(props: ReferencesGridProps) {
  const { preset, extensions, max, isUploadsLoading } = props

  const grid = useReferencesGrid(preset)
  const gridRef = useRef<HTMLDivElement>(null)

  usePointerDropTarget({
    ref: gridRef,
    accepts: acceptsReferenceDrop,
    onDrop: dropReference,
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
    <div ref={gridRef} className="min-h-36 concentric glass-control p-4">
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
