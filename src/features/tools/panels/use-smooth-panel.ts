'use client'

import { type SMOOTH_MOTION_MODES, type SmoothMotionRequest } from '@/core/tools/smooth-motion'
import { SMOOTH_MOTION_ROUTE } from '@/lib/api/tools'
import type { HistoryItem } from '@/lib/feed/output-items'
import { apiPost } from '@/lib/fetcher'

import { durationOf } from '../tool-item-meta'
import { useToolVersionRun } from '../use-tool-version-run'

type SmoothKind = (typeof SMOOTH_MOTION_MODES)[number]

interface BlurVersionResult {
  versionId: string
}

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
  const run = useToolVersionRun({ recordId: item.recordId })

  const handleRun = (mode: SmoothKind) => {
    void run.run(async () => {
      const result = await apiPost<BlurVersionResult>(SMOOTH_MOTION_ROUTE, {
        recordId: item.recordId,
        fromVersionId: versionId ?? undefined,
        mode,
      } satisfies SmoothMotionRequest)

      return result.versionId
    })
  }

  return {
    sourceFps: null,
    durationSec: durationOf(item),
    isRunning: run.isRunning,
    handleRun,
  }
}
