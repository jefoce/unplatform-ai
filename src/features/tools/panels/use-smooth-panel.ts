'use client'

import type { SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'
import type { HistoryItem } from '@/lib/feed/output-items'

import { durationOf } from '../tool-item-meta'
import { useToolRuns } from '../use-tool-runs'

type SmoothMode = (typeof SMOOTH_MOTION_MODES)[number]

interface UseSmoothPanelParams {
  item: HistoryItem
  versionId: string | null
}

/**
 * Duration and run state for the Smooth motion panel.
 * The reported source fps arrives with the tool protocol.
 */
export function useSmoothPanel(params: UseSmoothPanelParams) {
  const { item, versionId } = params
  const runs = useToolRuns({ item, versionId })

  const handleRun = (mode: SmoothMode) => {
    void runs.runSmooth(mode, null)
  }

  return {
    sourceFps: null,
    durationSec: durationOf(item),
    isRunning: runs.isSmoothRunning,
    handleRun,
  }
}
