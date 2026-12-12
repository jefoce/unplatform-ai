'use client'

import { useState } from 'react'

import { DEPTH_MODEL_ID, type DepthMapDetail } from '@/core/tools/depth-map'
import type { HistoryItem } from '@/lib/feed/output-items'

import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRuns } from '../use-tool-runs'

interface UseDepthPanelParams {
  item: HistoryItem
  versionId: string | null
}

/**
 * Invert and detail state plus the model gate for one Depth map run.
 */
export function useDepthPanel(params: UseDepthPanelParams) {
  const { item, versionId } = params
  const [isInvert, setIsInvert] = useState(false)
  const [detail, setDetail] = useState<DepthMapDetail>('standard')
  const runs = useToolRuns({ item, versionId })
  const download = useToolModelDownload()

  const handleRun = () => {
    download.check({
      modelIds: [DEPTH_MODEL_ID],
      onReady: () => {
        void runs.runDepth({ invert: isInvert, detail })
      },
    })
  }

  return {
    isInvert,
    detail,
    setIsInvert,
    setDetail,
    handleRun,
    download,
  }
}
