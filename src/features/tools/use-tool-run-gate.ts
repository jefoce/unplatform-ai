'use client'

import { type ToolModelDownload, useToolModelDownload } from './use-tool-model-download'

interface ToolRunGate {
  download: ToolModelDownload
  handleRun: () => void
  handleDownload: (modelId: string) => void
}

/**
 * Pre-run pack check shared by the tool panels.
 */
export function useToolRunGate(modelIds: string[], onRun: () => void): ToolRunGate {
  const download = useToolModelDownload()

  const handleRun = () => {
    download.check({ modelIds, onReady: onRun })
  }

  const handleDownload = (modelId: string) => {
    download.openFor([modelId])
  }

  return { download, handleRun, handleDownload }
}
