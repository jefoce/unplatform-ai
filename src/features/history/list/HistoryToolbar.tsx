'use client'

import { Folder } from 'lucide-react'

import { CONTROL_HEIGHT_CLASSES } from '@/ui/control-size'

import { HistoryFilterForm } from '../filters/HistoryFilterForm'
import { HistoryControls } from './HistoryControls'
import { countActiveFilters, useHistoryViewStore } from './view-store'

/**
 * Fixed history header.
 * Section pill, zoom, view switch and filters.
 */
export function HistoryToolbar() {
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

  // The 1px panel border shifts the row. A 10px bottom pad centers the controls on the island line.
  return (
    <div className="flex h-14 items-center justify-between gap-3 px-4 pb-2.5">
      <span
        className={`inline-flex items-center gap-1 rounded-control glass px-2 py-1 text-xs/4 font-medium text-fg shadow-toolbar ${CONTROL_HEIGHT_CLASSES.md}`}
      >
        <Folder size={16} className="text-fg-2" aria-hidden />
        History
      </span>
      <HistoryControls
        view={view}
        onViewChange={setView}
        zoom={zoom}
        onZoomChange={setZoom}
        activeCount={countActiveFilters(filters)}
        filter={<HistoryFilterForm />}
        landmark="history-toolbar"
      />
    </div>
  )
}
