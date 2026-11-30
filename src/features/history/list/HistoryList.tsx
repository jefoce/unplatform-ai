'use client'

import { useMemo, useRef } from 'react'

import type { MasonryRow } from '@/core/feed/masonry-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'
import { useMasonryWindow } from '@/lib/use-masonry-window'
import { useMediaWidth } from '@/lib/use-media-width'

import { listRowHeight, ROW_GAP } from './feed-layout'
import { HistoryRow } from './HistoryRow'
import { useHistoryViewStore } from './view-store'

interface HistoryListProps {
  items: HistoryItem[]
}

/**
 * Full-width rows, one per video generation.
 * Only rows near the viewport stay mounted, reusing the masonry window.
 */
export function HistoryList(props: HistoryListProps) {
  const { items } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const width = useMediaWidth(containerRef)

  const zoom = useHistoryViewStore((state) => {
    return state.zoom
  })

  const videos = useMemo(() => {
    return items.filter(isVideoItem)
  }, [items])

  const rowHeight = listRowHeight({ width, zoom })

  const rows = useMemo<MasonryRow[]>(() => {
    return videos.map((_item, index) => {
      return { y: index * rowHeight, height: rowHeight, items: [] }
    })
  }, [rowHeight, videos])

  const { start, end } = useMasonryWindow(rows, containerRef)

  return (
    <div
      ref={containerRef}
      className="relative"
      style={{ height: videos.length * rowHeight }}
      data-feed-view="list"
    >
      {videos.slice(start, end + 1).map((item, offset) => {
        const index = start + offset

        return (
          <div
            key={item.id}
            id={`history-item-${item.id}`}
            className="absolute inset-x-0 pt-1 pl-1"
            style={{ top: index * rowHeight, height: rowHeight - ROW_GAP }}
          >
            <HistoryRow item={item} />
          </div>
        )
      })}
    </div>
  )
}
