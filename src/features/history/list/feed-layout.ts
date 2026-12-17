import {
  DETAILS_MIN_WIDTH,
  HISTORY_GRID_GAP,
  IMAGE_GRID_GAP,
  ROW_MIN_HEIGHT,
} from '@/core/constants'
import type { RecordKind } from '@/core/feed/grid-item'
import { justifyRows } from '@/core/feed/justify-rows'
import type { MasonryItem, MasonryRow } from '@/core/feed/masonry-types'

import { listVideoShare, zoomToGridColumns } from './view-store'

export const MEDIA_ASPECT = 16 / 9
const ROW_TOP_PADDING = 4

export const MEDIA_ASPECT_CSS = '16 / 9'
export const ROW_GAP = 24
export const DETAILS_GUTTER = 12

/**
 * Width data attribute on a feed grid, set only once the grid is measured.
 */
export interface GridWidthAttribute {
  'data-grid-width'?: number
}

interface ListRowMetrics {
  width: number
  zoom: number
}

/**
 * Row pitch for the list.
 * Mirrors the media height plus the gap that separates rows.
 */
export function listRowHeight(params: ListRowMetrics): number {
  const { width, zoom } = params
  const share = listVideoShare(zoom)
  const mediaWidth = Math.min(share * width, width - DETAILS_MIN_WIDTH - DETAILS_GUTTER)
  const mediaHeight = Math.max(mediaWidth, 0) / MEDIA_ASPECT

  return Math.max(mediaHeight, ROW_MIN_HEIGHT) + ROW_TOP_PADDING + ROW_GAP
}

interface GridMetrics {
  width: number
  zoom: number
}

interface GridLayout {
  columns: number
  tileWidth: number
}

/**
 * Column count and square tile width for the grid at the current zoom.
 */
export function gridLayout(params: GridMetrics): GridLayout {
  const { width, zoom } = params
  const columns = zoomToGridColumns(zoom)
  const tileWidth = Math.max(0, (width - HISTORY_GRID_GAP * (columns - 1)) / columns)

  return { columns, tileWidth }
}

/**
 * Grid template that stretches every tile equally.
 */
export function gridTemplate(columns: number): string {
  return `repeat(${String(columns)}, minmax(0, 1fr))`
}

interface MasonryRowsParams {
  items: readonly MasonryItem[]
  width: number
  zoom: number
}

/**
 * Justified masonry rows shared by the real feed and its skeleton.
 */
export function masonryRows(params: MasonryRowsParams): readonly MasonryRow[] {
  const { items, width, zoom } = params

  return justifyRows({
    items,
    width,
    cols: zoomToGridColumns(zoom),
    gap: IMAGE_GRID_GAP,
  })
}

/**
 * Placeholder aspect for a first-load masonry row.
 */
export function skeletonAspect(kind: RecordKind): number {
  if (kind === 'video') {
    return MEDIA_ASPECT
  }

  return 1
}
