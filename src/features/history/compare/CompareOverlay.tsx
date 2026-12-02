'use client'

import type { CompareMode } from './compare-keys'
import type { CompareSelection } from './compare-selection'
import { ComparePane } from './ComparePane'

interface CompareOverlayProps {
  recordId: string
  mode: CompareMode
  selection: CompareSelection
}

/**
 * Two panes over the stage: the current cover and the held compare version.
 */
export function CompareOverlay(props: CompareOverlayProps) {
  const { recordId, mode, selection } = props

  return (
    <div
      data-compare-overlay={mode}
      className="absolute inset-0 z-30 grid grid-cols-2 gap-1 overflow-hidden rounded-card bg-stage"
    >
      <ComparePane recordId={recordId} version={selection.current} label={selection.currentLabel} />
      <ComparePane recordId={recordId} version={selection.compare} label={selection.compareLabel} />
    </div>
  )
}
