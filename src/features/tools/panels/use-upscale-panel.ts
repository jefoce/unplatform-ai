'use client'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolRole } from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import { useToolSources } from '../use-tool-sources'
import { useUpscaleRun } from '../use-upscale-run'

interface UseUpscalePanelParams {
  item: HistoryItem
  onClose: () => void
}

/**
 * Sources, run controller and close action for the Upscale panel.
 */
export function useUpscalePanel(params: UseUpscalePanelParams) {
  const { item, onClose } = params
  const { upscaleSources } = useToolSources(item.recordKind)
  const upscale = useUpscaleRun()
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'upscale_video' : 'upscale'
  const defaultModelId = defaultModelIdForToolRole(role)

  const handleCancel = () => {
    if (upscale.isRunning) {
      void upscale.cancel()
    }

    onClose()
  }

  return { sources: upscaleSources, upscale, role, defaultModelId, handleCancel }
}
