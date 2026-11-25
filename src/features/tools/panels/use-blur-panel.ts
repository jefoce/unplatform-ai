'use client'

import { useEffect, useState } from 'react'

import type { HistoryItem } from '@/lib/feed/output-items'

import { useBlurPreviewStore } from '../blur-preview-store'
import { useBlurPreview } from '../use-blur-preview'
import { useToolRuns } from '../use-tool-runs'

const BLUR_DEFAULT_STRENGTH = 40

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
  const runs = useToolRuns({ item, versionId })

  const preview = useBlurPreview({
    recordId: item.recordId,
    versionId,
    strength,
    isOpen: true,
  })

  useEffect(() => {
    return () => {
      useBlurPreviewStore.getState().clear()
    }
  }, [])

  const handleRun = () => {
    void runs.runBlur(strength, null)
  }

  return { strength, setStrength, preview, isRunning: runs.isBlurRunning, handleRun }
}
