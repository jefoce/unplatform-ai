'use client'

import { isNil } from 'lodash-es'
import type { DragEvent } from 'react'

import { regionForRef } from '@/core/mask/regions'
import { readMediaDrag } from '@/core/media/drag-payload'
import type { MaskRefItem } from '@/features/shared/mask-refs-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { ReferenceTileList } from '@/features/shared/references/ReferenceTileList'
import { toastError } from '@/lib/notify'

import { allowMediaDrop } from './drag-drop'
import { type MaskRefRow, MaskRefRowTile } from './mask-ref-row-tile'
import { resolveMediaDrag } from './resolve-media-drag'
import type { MaskEditorRefs } from './use-mask-editor-refs'

interface MaskRefsAreaProps {
  refs: MaskEditorRefs
  activeRegionIndex: number
}

/**
 * Area 2: references linked to an area, and the drop target that links one.
 */
export function MaskRefsArea(props: MaskRefsAreaProps) {
  const { refs, activeRegionIndex } = props

  const regions = useMaskRegionsStore((state) => {
    return state.regions
  })

  const rows: MaskRefRow[] = refs.items.flatMap((item: MaskRefItem, index) => {
    const region = regionForRef(regions, item.id)

    if (isNil(region)) {
      return []
    }

    return [
      {
        id: item.id,
        label: item.label,
        index,
        regionIndex: region.index,
        upload: item.upload,
      },
    ]
  })

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()

    const payload = readMediaDrag(event.dataTransfer)

    if (isNil(payload)) {
      return
    }

    resolveMediaDrag(payload)
      .then((item) => {
        if (!isNil(item)) {
          refs.add({ item, regionIndex: activeRegionIndex })
        }
      })
      .catch(toastError)
  }

  const handleRenderTile = (row: MaskRefRow) => {
    return <MaskRefRowTile key={row.id} row={row} onRemove={refs.remove} />
  }

  return (
    <div
      data-mask-refs-area
      onDrop={handleDrop}
      onDragOver={allowMediaDrop}
      className="flex max-h-[40%] min-h-0 shrink-0 flex-col gap-1 overflow-y-auto"
    >
      {rows.length === 0 && <p className="text-xxs text-fg-3">Drag images here or onto an area</p>}

      {rows.length > 0 && (
        <ReferenceTileList layout="grid" items={rows} renderTile={handleRenderTile} />
      )}
    </div>
  )
}
