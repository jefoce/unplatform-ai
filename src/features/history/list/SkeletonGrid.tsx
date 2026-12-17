'use client'

import { useRef } from 'react'

import { GRID_TILE_ASPECT, HISTORY_GRID_GAP } from '@/core/constants'
import type { RecordKind } from '@/core/feed/grid-item'
import { cn } from '@/lib/cn'
import { useMediaWidth } from '@/lib/use-media-width'

import { gridLayout, gridTemplate } from './feed-layout'
import { TILE_RADIUS } from './tile-radius'

const GRID_ROWS = 3

interface SkeletonGridProps {
  zoom: number
  kind: RecordKind
}

/**
 * First-load grid tiles sized by the real column template.
 */
export function SkeletonGrid(props: SkeletonGridProps) {
  const { zoom, kind } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const width = useMediaWidth(containerRef)
  const { columns } = gridLayout({ width, zoom })
  const radius = TILE_RADIUS.grid[kind]

  return (
    <div
      ref={containerRef}
      data-feed-view="grid"
      data-skeleton-zoom={zoom}
      className="grid p-1"
      style={{ gap: HISTORY_GRID_GAP, gridTemplateColumns: gridTemplate(columns) }}
    >
      {Array.from({ length: columns * GRID_ROWS }, (_, index) => {
        return (
          <div
            key={index}
            data-skeleton-item=""
            className={cn('animate-pulse bg-page-2', radius)}
            style={{ aspectRatio: GRID_TILE_ASPECT }}
          />
        )
      })}
    </div>
  )
}
