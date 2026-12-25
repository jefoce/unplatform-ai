'use client'

import { isOneOf } from '@/core/guards'
import { HistoryControls } from '@/features/history/list/HistoryControls'
import type { HistoryView } from '@/features/history/list/view-store'

import { countImageFilters, IMAGE_VIEWS, useImageViewStore } from './image-view-store'
import { ImageFilterForm } from './ImageFilterForm'
import { IslandShell } from './IslandShell'

/**
 * Low glass island: workspace tabs, filters, view and account controls.
 */
export function WorkspaceIsland() {
  const view = useImageViewStore((state) => {
    return state.view
  })

  const setView = useImageViewStore((state) => {
    return state.setView
  })

  const zoom = useImageViewStore((state) => {
    return state.zoom
  })

  const filters = useImageViewStore((state) => {
    return state.filters
  })

  const setZoom = useImageViewStore((state) => {
    return state.setZoom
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
        activeCount={countImageFilters(filters)}
        filter={<ImageFilterForm />}
        landmark="island-view-controls"
      />
    </IslandShell>
  )
}
