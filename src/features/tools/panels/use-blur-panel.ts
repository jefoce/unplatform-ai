'use client'

import { useEffect, useState } from 'react'

import type { BlurBackgroundRequest } from '@/core/tools/blur-background'
import { BLUR_BACKGROUND_ROUTE } from '@/lib/api/tools'
import type { HistoryItem } from '@/lib/feed/output-items'
import { apiPost } from '@/lib/fetcher'

import { useBlurPreviewStore } from '../blur-preview-store'
import { useBlurPreview } from '../use-blur-preview'
import { useToolVersionRun } from '../use-tool-version-run'

const BLUR_DEFAULT_STRENGTH = 40

interface BlurVersionResult {
  versionId: string
}

interface UseBlurPanelParams {
  item: HistoryItem
  versionId: string | null
}

/**
 * Strength, live preview and run state for the Blur background panel.
 */
export function useBlurPanel(params: UseBlurPanelParams) {
  const { item, versionId } = params
  const [strength, setStrength] = useState(BLUR_DEFAULT_STRENGTH)

  const preview = useBlurPreview({
    recordId: item.recordId,
    versionId,
    strength,
    isOpen: true,
  })

  const run = useToolVersionRun({ recordId: item.recordId })

  useEffect(() => {
    return () => {
      useBlurPreviewStore.getState().clear()
    }
  }, [])

  const handleRun = () => {
    void run.run(async () => {
      const result = await apiPost<BlurVersionResult>(BLUR_BACKGROUND_ROUTE, {
        recordId: item.recordId,
        fromVersionId: versionId ?? undefined,
        strength,
      } satisfies BlurBackgroundRequest)

      return result.versionId
    })
  }

  return { strength, setStrength, preview, isRunning: run.isRunning, handleRun }
}
