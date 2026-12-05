'use client'

import { useRef } from 'react'

import { DETAILS_MIN_WIDTH } from '@/core/constants'
import type { RecordKind } from '@/core/feed/grid-item'
import { cn } from '@/lib/cn'
import { useMediaWidth } from '@/lib/use-media-width'

import { DETAILS_GUTTER, listRowHeight, MEDIA_ASPECT_CSS, ROW_GAP } from './feed-layout'
import { TILE_RADIUS } from './tile-radius'
import { listVideoShare } from './view-store'

const LIST_ROWS = 3

interface SkeletonListProps {
  zoom: number
  kind: RecordKind
}

/**
 * First-load list rows sized like the real row.
 */
export function SkeletonList(props: SkeletonListProps) {
  const { zoom, kind } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const width = useMediaWidth(containerRef)
  const rowHeight = listRowHeight({ width, zoom })
  const share = listVideoShare(zoom)
  const radius = TILE_RADIUS.list[kind]

  return (
    <div
      ref={containerRef}
      data-feed-view="list"
      data-skeleton-zoom={zoom}
      className="relative"
      style={{ height: LIST_ROWS * rowHeight }}
    >
      {Array.from({ length: LIST_ROWS }, (_, index) => {
        return (
          <div
            key={index}
            data-skeleton-item=""
            className="absolute inset-x-0 pt-1 pl-1"
            style={{ top: index * rowHeight, height: rowHeight - ROW_GAP }}
          >
            <div className="flex h-full gap-3">
              <div
                className={cn('shrink-0 animate-pulse bg-page-2', radius)}
                style={{
                  width: `${String(share * 100)}%`,
                  maxWidth: `calc(100% - ${String(DETAILS_MIN_WIDTH)}px - ${String(
                    DETAILS_GUTTER,
                  )}px)`,
                  aspectRatio: MEDIA_ASPECT_CSS,
                }}
              />
              <div className="min-h-0 flex-1 animate-pulse rounded-card bg-page-2" />
            </div>
          </div>
        )
      })}
    </div>
  )
}
