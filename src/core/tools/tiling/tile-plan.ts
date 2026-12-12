import { isNil } from 'lodash-es'

import { UPSCALE_TILE_OVERLAP_PX, UPSCALE_TILE_PX } from '@/core/constants'

import type { UpscaleToolInput } from '../tool-inputs'

export type UpscaleScale = UpscaleToolInput['scale']

/**
 * A plan scale of 1 keeps pixel dimensions, which non-upscale tools use.
 */
type TileScale = 1 | UpscaleScale

export interface TileRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * One axis of the grid. `before` and `after` are the overlaps
 * with the previous and next span, zero at the image border.
 */
export interface TileSpan {
  start: number
  length: number
  before: number
  after: number
}

interface TilePlacement {
  column: number
  row: number
  source: TileRect
  dest: TileRect
}

export interface TilePlan {
  sourceWidth: number
  sourceHeight: number
  scale: TileScale
  columns: TileSpan[]
  rows: TileSpan[]
  tiles: TilePlacement[]
}

export interface TilePlanParams {
  width: number
  height: number
  scale: TileScale
  tileSize?: number
  overlap?: number
}

interface AxisSpanParams {
  length: number
  tileSize: number
  overlap: number
}

function axisSpans(params: AxisSpanParams): TileSpan[] {
  const { length, tileSize, overlap } = params

  if (!Number.isInteger(length) || length < 1) {
    throw new RangeError(`Image side must be a positive integer, got ${String(length)}`)
  }

  const stride = Math.max(1, tileSize - overlap)
  const spans: TileSpan[] = []
  let previous: TileSpan | null = null

  for (let start = 0; ; start += stride) {
    const span: TileSpan = {
      start,
      length: Math.min(tileSize, length - start),
      before: 0,
      after: 0,
    }

    if (!isNil(previous)) {
      const overlap = Math.max(0, previous.start + previous.length - start)

      previous.after = overlap
      span.before = overlap
    }

    spans.push(span)
    previous = span

    if (start + tileSize >= length) {
      break
    }
  }

  return spans
}

export function planTiles(params: TilePlanParams): TilePlan {
  const {
    width,
    height,
    scale,
    tileSize = UPSCALE_TILE_PX,
    overlap = UPSCALE_TILE_OVERLAP_PX,
  } = params

  const columns = axisSpans({ length: width, tileSize, overlap })
  const rows = axisSpans({ length: height, tileSize, overlap })
  const tiles: TilePlacement[] = []

  for (const [row, spanY] of rows.entries()) {
    for (const [column, spanX] of columns.entries()) {
      tiles.push({
        column,
        row,
        source: {
          x: spanX.start,
          y: spanY.start,
          width: spanX.length,
          height: spanY.length,
        },
        dest: {
          x: spanX.start * scale,
          y: spanY.start * scale,
          width: spanX.length * scale,
          height: spanY.length * scale,
        },
      })
    }
  }

  return { sourceWidth: width, sourceHeight: height, scale, columns, rows, tiles }
}
