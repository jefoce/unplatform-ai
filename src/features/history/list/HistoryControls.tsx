'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { FilterPopover } from '../filters/FilterPopover'
import { JobsButton } from './JobsButton'
import type { HistoryView } from './view-store'
import { ViewToggle } from './ViewToggle'
import { ZoomSlider } from './ZoomSlider'

interface HistoryControlsProps {
  view: HistoryView
  views?: readonly HistoryView[]
  onViewChange: (view: HistoryView) => void
  zoom: number
  onZoomChange: (zoom: number) => void
  activeCount: number
  filter: ReactNode

  /**
   * Optional landmark for the e2e layout fixture.
   */
  landmark?: string
}

/**
 * Zoom, view switch, jobs and filter for both history tabs.
 * Publishes the right edge of the last control for the toast offset.
 */
export function HistoryControls(props: HistoryControlsProps) {
  const clusterRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = clusterRef.current

    if (isNil(node)) {
      return
    }

    const publish = () => {
      const rect = node.getBoundingClientRect()

      // The hidden tab keeps an empty rect. The visible tab owns the offset.
      if (rect.width === 0) {
        return
      }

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

  return (
    <div
      ref={clusterRef}
      data-history-controls=""
      data-landmark={props.landmark}
      className="flex items-center gap-2"
    >
      <ZoomSlider zoom={props.zoom} onZoomChange={props.onZoomChange} />
      <ViewToggle view={props.view} views={props.views} onViewChange={props.onViewChange} />
      <JobsButton />
      <FilterPopover activeCount={props.activeCount}>{props.filter}</FilterPopover>
    </div>
  )
}
