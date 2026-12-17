'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { FIT_ZOOM, restoreZoom, type ViewerZoom, type ZoomState, type ZoomView } from './zoom-math'
import { getViewerZoom, setViewerZoom } from './zoom-store'

interface ViewerZoomParams {
  stateKey: string | undefined
  resetKey: string
  aspect: number | undefined
  view: ZoomView
}

function zoomFrom(saved: ViewerZoom | undefined): ZoomState {
  if (isNil(saved)) {
    return FIT_ZOOM
  }

  return { scale: saved.scale, offset: saved.offset, isAnimated: false }
}

/**
 * Zoom and pan kept in one slot per record while the viewer stays open.
 */
export function useViewerZoom(params: ViewerZoomParams) {
  const { stateKey, resetKey, aspect, view } = params
  const savedRef = useRef<ViewerZoom | undefined>(undefined)

  const [zoom, setZoom] = useState<ZoomState>(() => {
    if (isNil(stateKey)) {
      return FIT_ZOOM
    }

    return zoomFrom(getViewerZoom(stateKey))
  })

  const [lastResetKey, setLastResetKey] = useState(resetKey)

  if (lastResetKey !== resetKey) {
    setLastResetKey(resetKey)

    if (isNil(stateKey)) {
      setZoom(FIT_ZOOM)
    }
  }

  useEffect(() => {
    if (isNil(stateKey)) {
      savedRef.current = undefined

      return
    }

    savedRef.current = getViewerZoom(stateKey)
  }, [stateKey])

  useLayoutEffect(() => {
    if (isNil(stateKey) || isNil(savedRef.current)) {
      return
    }

    setZoom(restoreZoom({ saved: savedRef.current, view, aspect }))
  }, [aspect, stateKey, view])

  useLayoutEffect(() => {
    if (isNil(stateKey) || view.contentWidth === 0) {
      return
    }

    const viewAspect = view.contentWidth / view.contentHeight
    const saved: ViewerZoom = { scale: zoom.scale, offset: zoom.offset, aspect: viewAspect, view }

    savedRef.current = saved
    setViewerZoom(stateKey, saved)
  }, [aspect, stateKey, view, zoom])

  return { zoom, setZoom }
}
