'use client'

import type { ToolModelDownload } from './use-tool-model-download'

interface ToolRunGate {
  handleRun: () => void
  handleDownload: (modelId: string) => void
}

interface UseToolRunGateParams {
  download: ToolModelDownload
  modelIds: string[]
  onRun: () => void
}

/**
 * Pre-run pack check shared by the tool panels.
 */
export function useToolRunGate(params: UseToolRunGateParams): ToolRunGate {
  const { download, modelIds, onRun } = params

  const handleRun = () => {
    download.check({ modelIds, onReady: onRun })
  }

  const handleDownload = (modelId: string) => {
    download.openFor([modelId])
  }

  return { handleRun, handleDownload }
}
