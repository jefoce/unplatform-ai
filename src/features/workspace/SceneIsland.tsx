'use client'

import { isOneOf } from '@/core/guards'
import { HistoryControls } from '@/features/history/list/HistoryControls'
import type { HistoryView } from '@/features/history/list/view-store'

import { IMAGE_VIEWS } from './image-view-store'
import { IslandShell } from './IslandShell'
import { countSceneFilters, useSceneViewStore } from './scene-view-store'
import { SceneFilterForm } from './SceneFilterForm'

/** The island of the Image tab, with the view and filters of the 3D tab. */
export function SceneIsland() {
  const view = useSceneViewStore((state) => {
    return state.view
  })

  const setView = useSceneViewStore((state) => {
    return state.setView
  })

  const zoom = useSceneViewStore((state) => {
    return state.zoom
  })

  const setZoom = useSceneViewStore((state) => {
    return state.setZoom
  })

  const filters = useSceneViewStore((state) => {
    return state.filters
  })

  const handleViewChange = (next: HistoryView) => {
    if (isOneOf(IMAGE_VIEWS, next)) {
      setView(next)
    }
  }

  return (
    <IslandShell>
      <HistoryControls
        view={view}
        views={IMAGE_VIEWS}
        onViewChange={handleViewChange}
        zoom={zoom}
        onZoomChange={setZoom}
        activeCount={countSceneFilters(filters)}
        filter={<SceneFilterForm />}
      />
    </IslandShell>
  )
}
