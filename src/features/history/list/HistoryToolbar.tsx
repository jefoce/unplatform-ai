'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import { Folder } from 'lucide-react'

import { FilterPopover } from '../filters/FilterPopover'
import { HistoryFilterForm } from '../filters/HistoryFilterForm'
import { JobsButton } from './JobsButton'
import { countActiveFilters, useHistoryViewStore } from './view-store'
import { ViewToggle } from './ViewToggle'
import { ZoomSlider } from './ZoomSlider'

/** Fixed history header: section pill, zoom, view switch and filters. */
export function HistoryToolbar() {
  const filterRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = filterRef.current

    if (isNil(node)) {
      return
    }

    const publish = () => {
      const rect = node.getBoundingClientRect()
      const right = Math.max(0, Math.round(window.innerWidth - rect.right))

      document.documentElement.style.setProperty('--toast-right', `${String(right)}px`)
    }

    publish()

    const observer = new ResizeObserver(publish)

    observer.observe(node)
    window.addEventListener('resize', publish)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', publish)
      document.documentElement.style.removeProperty('--toast-right')
    }
  }, [])

  const filters = useHistoryViewStore((state) => {
    return state.filters
  })

  const view = useHistoryViewStore((state) => {
    return state.view
  })

  const setView = useHistoryViewStore((state) => {
    return state.setView
  })

  const zoom = useHistoryViewStore((state) => {
    return state.zoom
  })

  const setZoom = useHistoryViewStore((state) => {
    return state.setZoom
  })

  return (
    <div className="flex h-14 items-center justify-between gap-3 px-4">
      <span className="inline-flex h-8 items-center gap-1 rounded-lg glass px-2 py-1 text-xs/4 font-medium text-fg shadow-toolbar">
        <Folder size={16} className="text-fg-2" aria-hidden />
        History
      </span>
      <div className="flex items-center gap-2">
        <ZoomSlider zoom={zoom} onZoomChange={setZoom} />
        <ViewToggle view={view} onViewChange={setView} />
        <JobsButton />
        <div ref={filterRef}>
          <FilterPopover activeCount={countActiveFilters(filters)}>
            <HistoryFilterForm />
          </FilterPopover>
        </div>
      </div>
    </div>
  )
}
