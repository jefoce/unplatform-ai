'use client'

import { isOneOf } from '@/core/guards'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { useIsFeedScrolled } from '@/features/history/list/feed-scroll'
import { HistoryControls } from '@/features/history/list/HistoryControls'
import type { HistoryView } from '@/features/history/list/view-store'
import { openSettings } from '@/features/settings/settings-store'
import { cn } from '@/lib/cn'

import { countImageFilters, IMAGE_VIEWS, useImageViewStore } from './image-view-store'
import { ImageFilterForm } from './ImageFilterForm'
import { IslandTabs } from './IslandTabs'

const ISLAND_CLASSES =
  'pointer-events-auto flex w-full items-center justify-between gap-2 pr-4 transition-opacity duration-200 ease-out'

const REST_CLASSES = 'opacity-100'

const SCROLLED_CLASSES =
  'opacity-10 hover:opacity-100 has-data-[state=open]:opacity-100 has-[[aria-expanded=true]]:opacity-100 has-[:focus-visible]:opacity-100 pointer-coarse:opacity-100'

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
  const opacityClasses = isScrolled ? SCROLLED_CLASSES : REST_CLASSES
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
      className={cn(ISLAND_CLASSES, opacityClasses)}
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
