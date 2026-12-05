'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MasonryRow } from '@/core/feed/masonry-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'
import { useMasonryWindow } from '@/lib/use-masonry-window'
import { useMediaWidth } from '@/lib/use-media-width'

import { listRowHeight, ROW_GAP } from './feed-layout'
import { HistoryRow } from './HistoryRow'
import { useHistoryViewStore } from './view-store'

interface MeasuredRows {
  key: string
  heights: Record<string, number>
}

interface ListMetric {
  y: number
  height: number
  content: number
}

interface ListMetricsParams {
  ids: string[]
  heights: Record<string, number>
  baseContent: number
}

const NO_HEIGHTS: Record<string, number> = {}

function listMetrics(params: ListMetricsParams): ListMetric[] {
  const { ids, heights, baseContent } = params
  const metrics: ListMetric[] = []
  let top = 0

  for (const id of ids) {
    const content = Math.max(baseContent, heights[id] ?? 0)
    const height = content + ROW_GAP

    metrics.push({ y: top, height, content })
    top += height
  }

  return metrics
}

function totalHeightOf(metrics: ListMetric[]): number {
  const last = metrics.at(-1)

  if (isNil(last)) {
    return 0
  }

  return last.y + last.height
}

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
  const baseContent = Math.max(rowHeight - ROW_GAP, 0)
  const layoutKey = `${String(width)}:${String(zoom)}`
  const [measured, setMeasured] = useState<MeasuredRows>({ key: '', heights: {} })
  const heights = measured.key === layoutKey ? measured.heights : NO_HEIGHTS

  const handleMeasuredHeight = useCallback(
    (id: string, height: number) => {
      setMeasured((previous) => {
        let nextHeights: Record<string, number> = {}

        if (previous.key === layoutKey) {
          nextHeights = { ...previous.heights }
        }

        if (nextHeights[id] === height) {
          return previous
        }

        nextHeights[id] = height

        return { key: layoutKey, heights: nextHeights }
      })
    },
    [layoutKey],
  )

  const metrics = useMemo(() => {
    const ids = videos.map((item) => {
      return item.id
    })

    return listMetrics({ ids, heights, baseContent })
  }, [baseContent, heights, videos])

  const rows = useMemo<MasonryRow[]>(() => {
    return metrics.map((metric) => {
      return { y: metric.y, height: metric.height, items: [] }
    })
  }, [metrics])

  const totalHeight = totalHeightOf(metrics)
  const { start, end } = useMasonryWindow(rows, containerRef)

  return (
    <div
      ref={containerRef}
      className="relative"
      style={{ height: totalHeight }}
      data-feed-view="list"
    >
      {videos.slice(start, end + 1).map((item, offset) => {
        const index = start + offset
        const metric = metrics[index]

        if (isNil(metric)) {
          return null
        }

        return (
          <div
            key={item.id}
            id={`history-item-${item.id}`}
            className="absolute inset-x-0 pt-1 pl-1"
            style={{ top: metric.y, height: metric.content }}
          >
            <HistoryRow item={item} onMeasuredHeight={handleMeasuredHeight} />
          </div>
        )
      })}
    </div>
  )
}
