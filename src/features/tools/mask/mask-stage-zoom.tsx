import { isNil } from 'lodash-es'

import { ZoomControls } from '@/ui/ZoomControls'

import type { StageBox } from './mask-stage-box'

interface MaskStageZoomParams {
  box: StageBox | null
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
}

/**
 * Zoom controls pinned to the fitted image box.
 */
export function MaskStageZoom(params: MaskStageZoomParams) {
  const { box, scale } = params

  if (isNil(box)) {
    return null
  }

  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
    >
      <ZoomControls
        percent={`${String(Math.round(scale * 100))}%`}
        onZoomIn={params.onZoomIn}
        onZoomOut={params.onZoomOut}
        onFit={params.onFit}
      />
    </div>
  )
}
