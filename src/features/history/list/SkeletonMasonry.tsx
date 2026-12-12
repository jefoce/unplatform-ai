'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import type { RecordKind } from '@/core/feed/grid-item'
import type { MasonryRow } from '@/core/feed/masonry-types'
import { cn } from '@/lib/cn'
import { useMediaWidth } from '@/lib/use-media-width'

import { masonryRows, skeletonAspect } from './feed-layout'
import { TILE_RADIUS } from './tile-radius'
import { zoomToGridColumns } from './view-store'

const MASONRY_ROWS = 2

function totalHeight(row: MasonryRow | undefined): number {
  if (isNil(row)) {
    return 0
  }

  return row.y + row.height
}

interface SkeletonMasonryProps {
  zoom: number
  kind: RecordKind
}

/**
 * First-load masonry tiles justified by the real row function.
 */
export function SkeletonMasonry(props: SkeletonMasonryProps) {
  const { zoom, kind } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const width = useMediaWidth(containerRef)
  const columns = zoomToGridColumns(zoom)
  const aspect = skeletonAspect(kind)
  const radius = TILE_RADIUS.masonry[kind]

  const rows = masonryRows({
    items: Array.from({ length: columns * MASONRY_ROWS }, (_, index) => {
      return { id: `skeleton-${String(index)}`, aspect }
    }),
    width,
    zoom,
  })

  const height = totalHeight(rows.at(-1))

  return (
    <div
      ref={containerRef}
      data-feed-view="masonry"
      data-skeleton-zoom={zoom}
      className="relative w-full"
      style={{ height }}
    >
      {rows.map((row) => {
        return row.items.map((tile) => {
          return (
            <div
              key={tile.id}
              data-skeleton-item=""
              className="absolute"
              style={{ left: tile.x, top: row.y, width: tile.width, height: tile.height }}
            >
              <div className={cn('size-full animate-pulse bg-page-2', radius)} />
            </div>
          )
        })
      })}
    </div>
  )
}
