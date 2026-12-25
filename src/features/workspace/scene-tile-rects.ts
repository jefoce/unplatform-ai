import { HISTORY_GRID_GAP } from '@/core/constants'
import type { SceneRecord } from '@/core/schemas/scene-record'
import { gridLayout, masonryRows } from '@/features/history/list/feed-layout'
import type { HistoryView } from '@/features/history/list/view-store'
import { sceneAspect } from '@/features/scene/scene-card-actions'

interface TileRect {
  id: string
  left: number
  top: number
  width: number
  height: number
}

interface TileRectsParams {
  scenes: readonly SceneRecord[]
  view: HistoryView
  zoom: number
  width: number
}

function masonryRects(params: TileRectsParams): TileRect[] {
  const { scenes, zoom, width } = params

  const rows = masonryRows({
    items: scenes.map((scene) => {
      return { id: scene.id, aspect: sceneAspect(scene) }
    }),
    width,
    zoom,
  })

  return rows.flatMap((row) => {
    return row.items.map((tile) => {
      return { id: tile.id, left: tile.x, top: row.y, width: tile.width, height: tile.height }
    })
  })
}

function gridRects(params: TileRectsParams): TileRect[] {
  const { scenes, zoom, width } = params
  const { columns, tileWidth } = gridLayout({ width, zoom })
  const step = tileWidth + HISTORY_GRID_GAP

  return scenes.map((scene, index) => {
    return {
      id: scene.id,
      left: (index % columns) * step,
      top: Math.floor(index / columns) * step,
      width: tileWidth,
      height: tileWidth,
    }
  })
}

/** Where each scene goes: the rows and columns of the Image feed at the same zoom. */
export function tileRects(params: TileRectsParams): TileRect[] {
  if (params.width <= 0) {
    return []
  }

  if (params.view === 'grid') {
    return gridRects(params)
  }

  return masonryRects(params)
}
