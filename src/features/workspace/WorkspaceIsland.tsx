'use client'

import { isOneOf } from '@/core/guards'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { useIsFeedScrolled } from '@/features/history/list/feed-scroll'
import { HistoryControls } from '@/features/history/list/HistoryControls'
import type { HistoryView } from '@/features/history/list/view-store'
import { openSettings } from '@/features/settings/settings-store'

import { countImageFilters, IMAGE_VIEWS, useImageViewStore } from './image-view-store'
import { ImageFilterForm } from './ImageFilterForm'
import { IslandTabs } from './IslandTabs'

// The island stays fully opaque while the feed scrolls under it, so its glass keeps
// covering the cards. data-scrolled still marks the state for styling and tests.
const ISLAND_CLASSES = 'pointer-events-auto flex w-full items-center justify-between gap-2 pr-4'

function handleOpenSettings(): void {
  openSettings()
}

/**
 * Low glass island: workspace tabs, filters, view and account controls.
 */
export function WorkspaceIsland() {
  const provider = useProviderReady()
  const isScrolled = useIsFeedScrolled()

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

  const settingsLabel = provider.isKeyMissing ? 'Settings, API key missing' : 'Settings'
  const dataScrolled = isScrolled ? 'true' : 'false'

  const handleViewChange = (next: HistoryView): void => {
    if (isOneOf(IMAGE_VIEWS, next)) {
      setView(next)
    }
  }

  return (
    <header
      data-island="true"
      data-scrolled={dataScrolled}
      className={ISLAND_CLASSES}
      data-landmark="workspace-island"
    >
      <IslandTabs
        isKeyMissing={provider.isKeyMissing}
        settingsLabel={settingsLabel}
        onOpenSettings={handleOpenSettings}
      />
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
    </header>
  )
}
